// どうぐ・アップグレード・値段・生産量の計算（企画書 6-2〜6-3）
(function (K) {
  'use strict';
  var G = {};
  var S = function () { return K.state; };

  // 保存しない一時的な状態（バフなど）
  K.rt = {
    praiseUntil: 0, praiseReadyAt: 0,
    buffs: {},             // id: { until, dur }（js/guest.js の EFFECTS）
    kadoLeft: 0,           // ほし形消しゴム: のこりの こする かず
    kadoMax: 0, kadoMult: 10, // ほし形消しゴム: ★で かわる
    rocket: null,          // ロケットけしゴム: { left: のこりの こま, max, rubs, lastBig }
    jumbo: null,           // ジャンボけしゴム: { left: のこりの こする かず, max, mins }
    neriMult: 5, kaoriMult: 2, dendoMult: 3, sandWear: 2, // ★で かわる つよさ
    hold: [],              // もっている ゲストけしゴムの id（あたらしい ものが うしろ）
    rubTimes: [],          // 直近のこする時刻（あつあつ判定）
    maxRubRate: 0,
    blowStreak: 0,
    lastAction: Date.now(),
    sessionStart: Date.now(),
    restShown: false,
    blownUntil: 0,
    mess: 0                // こすって つくえに ちらかった つぶ（ふくと まとめて もらえる）
  };

  G.buildingById = {};
  K.data.buildings.forEach(function (b, i) { b.index = i; G.buildingById[b.id] = b; });
  G.upgradeById = {};
  K.data.upgrades.forEach(function (u) { G.upgradeById[u.id] = u; });
  G.materialById = {};
  K.data.materials.forEach(function (m) { G.materialById[m.id] = m; });

  function has(id) { return !!S().upgrades[id]; }
  function hasShard(id) { return !!S().shardUpgrades[id]; }
  G.has = has;
  G.hasShard = hasShard;

  // --- 値段 ---
  function discount() { return hasShard('discount10') ? 0.9 : hasShard('discount') ? 0.95 : 1; }

  G.price = function (id, amount) {
    var b = G.buildingById[id];
    var owned = S().buildings[id];
    amount = amount || 1;
    var r = K.data.PRICE_GROWTH;
    var first = b.cost * Math.pow(r, owned) * discount();
    return Math.ceil(first * (Math.pow(r, amount) - 1) / (r - 1));
  };

  // いま買える いちばん多い かず（0 なら 1こも 買えない）
  G.maxBuy = function (id) {
    var b = G.buildingById[id], r = K.data.PRICE_GROWTH, c = S().crumbs;
    var first = b.cost * Math.pow(r, S().buildings[id]) * discount();
    if (!(first > 0) || c < first) return 0;
    var n = Math.floor(Math.log(1 + c * (r - 1) / first) / Math.log(r));
    n = Math.max(1, Math.min(n, 100000));
    while (n > 0 && G.price(id, n) > c) n--;
    while (n < 100000 && G.price(id, n + 1) <= c) n++;
    return n;
  };

  G.sellValue = function (id, amount) {
    var owned = S().buildings[id];
    amount = Math.min(amount || 1, owned);
    if (amount <= 0) return 0;
    var b = G.buildingById[id];
    var r = K.data.PRICE_GROWTH;
    var first = b.cost * Math.pow(r, owned - amount) * discount();
    return Math.floor(first * (Math.pow(r, amount) - 1) / (r - 1) * K.data.SELL_RATE);
  };

  G.buy = function (id, amount) {
    var cost = G.price(id, amount);
    if (S().crumbs < cost || !K.challenge.canOwn(id)) return false;
    S().crumbs -= cost;
    S().buildings[id] += amount;
    return true;
  };

  G.sell = function (id, amount) {
    var s = S();
    amount = Math.min(amount, s.buildings[id]);
    if (amount <= 0) return false;
    s.crumbs += G.sellValue(id, amount);
    // ただで もらった どうぐ（かけらの おみせの「アリさんの引っこし」「指の引っこし」）を 売ると、もっている つぶが この周に あつめた つぶより 多くなって
    // ズル（js/guard.js の bank）に されていた（2026-12-22）。クッキークリッカーと 同じく、そのときは 売った つぶも あつめた ことに する
    if (s.crumbs > s.totalCrumbs) s.totalCrumbs = s.crumbs;
    if (s.totalCrumbs > s.allTimeCrumbs) s.allTimeCrumbs = s.totalCrumbs;
    s.buildings[id] -= amount;
    s.stats.sold += amount;
    return true;
  };

  // --- 生産量 ---
  function nonFingerCount() {
    var n = 0;
    K.data.buildings.forEach(function (b) { if (b.id !== 'finger') n += S().buildings[b.id]; });
    return n;
  }

  G.fingerBonus = function () {
    if (!has('f4')) return 0;
    var add = 0.1;
    ['f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12', 'f13', 'f14'].forEach(function (id) { if (has(id)) add *= G.upgradeById[id].mult; });
    return add * nonFingerCount();
  };

  function fingerDoubles() {
    var m = 1;
    ['f1', 'f2', 'f3'].forEach(function (id) { if (has(id)) m *= 2; });
    return m;
  }

  G.buildingMult = function (id) {
    if (id === 'finger') return fingerDoubles();
    var m = 1;
    for (var i = 1; i <= 13; i++) if (has('b_' + id + '_' + i)) m *= 2;
    return m;
  };

  // 1こあたりの /s（全体の倍率なし）
  G.unitCps = function (id) {
    var b = G.buildingById[id];
    var base = b.cps * G.buildingMult(id);
    if (id === 'finger') base += G.fingerBonus();
    return base;
  };

  // かげの じっせき（ズルなど）は かぞえない。/s の ボーナスにも ならない（クッキークリッカーの shadow achievement）
  G.achievementCount = function () {
    return Object.keys(S().achievements).filter(function (id) { return !G.shadowIds[id]; }).length;
  };
  G.shadowIds = {};
  K.data.achievements.forEach(function (a) { if (a.shadow) G.shadowIds[a.id] = true; });
  G.achievementTotal = K.data.achievements.filter(function (a) { return !a.shadow; }).length;

  // 文房具シリーズ（全体 +○%）と カスはかせの助手（ずかんの 数 × ○%）
  var globalUps = K.data.upgrades.filter(function (u) { return u.kind === 'globalPct' || u.kind === 'zukanMult'; });
  // どうぐの 50こ からの 段階アップグレードの「全体の /s +○%」（かけ算。書いてある % が そのまま ふえる）
  var tierAllUps = K.data.upgrades.filter(function (u) { return u.allPct > 0; });
  G.upgradeMult = function () {
    var m = 1, found = null;
    tierAllUps.forEach(function (u) { if (has(u.id)) m *= 1 + u.allPct; });
    globalUps.forEach(function (u) {
      if (!has(u.id)) return;
      if (u.kind === 'globalPct') m *= 1 + u.pct;
      else {
        if (found === null) found = K.evo.foundCount();
        m *= 1 + u.add * found;
      }
    });
    return m;
  };

  G.globalMult = function () {
    var shardBonus = K.challenge.rule('noShard') ? 1 : 1 + K.ascend.perShard() * S().shards; // ちょうせん「かけらを忘れる」
    var m = (1 + 0.01 * G.achievementCount()) * shardBonus * K.evo.bonusMult();
    m *= K.challenge.mult(); // クリアした ちょうせん 1つにつき 2倍
    if (hasShard('secret50')) m *= 1.5;
    if (hasShard('secret100')) m *= 2;
    if (hasShard('secret500')) m *= 3;
    m *= G.upgradeMult();
    return m;
  };

  G.buildingCps = function (id) {
    return G.unitCps(id) * S().buildings[id] * G.globalMult();
  };

  // ぜんたいの /s のうち この どうぐの わりあい（0〜1）
  G.share = function (id) {
    var all = G.baseCps();
    return all > 0 ? G.buildingCps(id) / all : 0;
  };

  // どうぐごとの「これまでに だした つぶ」を たす。sec は バフこみの びょう数
  G.addProduced = function (sec) {
    var p = S().produced;
    K.data.buildings.forEach(function (b) {
      if (S().buildings[b.id]) p[b.id] = (p[b.id] || 0) + G.buildingCps(b.id) * sec;
    });
  };

  // バフなしの /s（オフライン進行に使う）
  G.baseCps = function () {
    var sum = 0;
    K.data.buildings.forEach(function (b) { sum += G.unitCps(b.id) * S().buildings[b.id]; });
    return sum * G.globalMult();
  };

  G.praiseActive = function () { return Date.now() < K.rt.praiseUntil; };
  G.buffActive = function (id) { var b = K.rt.buffs[id]; return !!b && Date.now() < b.until; };

  G.cpsMult = function () {
    var m = 1;
    if (G.praiseActive()) m *= 1.5;
    if (G.buffActive('frenzy')) m *= 7;
    if (G.buffActive('kaori')) m *= K.rt.kaoriMult || 2;
    if (K.drawer && K.drawer.buffActive('cps2')) m *= 2;
    if (K.ads && K.ads.boostActive()) m *= 2;
    return m;
  };

  // ちらかり: こする たびに 1、さいだい 50。ふくと ちらかり × こする ちから × 0.5 を まとめて もらえる
  G.MESS_MAX = 50;
  G.blowGain = function () { return (K.rt.mess || 0) * G.clickPower() * 0.5; };

  G.cps = function () { return G.baseCps() * G.cpsMult(); };

  G.rubPercent = function () {
    var p = 0;
    for (var i = 1; i <= 5; i++) if (has('r' + i)) p += 0.01;
    if (hasShard('rubPower3')) p += 0.03;
    else if (hasShard('rubPower')) p += 0.01;
    return p;
  };

  G.clickPower = function () {
    if (K.challenge.rule('noRub')) return 0; // ちょうせん「しずかなつくえ」
    var p = 1 * fingerDoubles() + G.fingerBonus();
    p += G.cps() * G.rubPercent();
    // ごりごりタイム（777倍）と ざらざらタイム（20倍）は かさならない。大きい ほうだけ（2026-11-11 かさねると 1回で 何日ぶんも 入って 勝負が 決まって しまった）
    var rubX = 1;
    if (G.buffActive('scrub')) rubX = 777;
    if (K.drawer && K.drawer.buffActive('rub10')) rubX = Math.max(rubX, K.drawer.RUB_MULT);
    p *= rubX;
    if (K.ads && K.ads.boostActive()) p *= 2;
    return p;
  };

  // --- つぶを ふやす ---
  G.earn = function (n, handmade) {
    var s = S();
    s.crumbs += n;
    s.totalCrumbs += n;
    s.allTimeCrumbs += n;
    if (handmade) { s.handmade += n; s.stats.allHandmade += n; }
  };

  // --- アップグレード ---
  G.upgradeUnlocked = function (u) {
    var s = S();
    if (u.building) return s.buildings[u.building] >= u.need;
    if (u.needHandmade != null) return s.handmade >= u.needHandmade;
    if (u.needGuests != null) return K.guest.total() >= u.needGuests;
    if (u.needTotal != null) return s.totalCrumbs >= u.needTotal;
    if (u.needZukan != null) return K.evo.foundCount() >= u.needZukan;
    return true;
  };

  // 店に並べるアップグレード（買っていなくて、条件を満たしたもの）を安い順に
  G.availableUpgrades = function () {
    return K.data.upgrades.filter(function (u) { return !has(u.id) && G.upgradeUnlocked(u); })
      .sort(function (a, b) { return a.cost - b.cost; });
  };

  G.buyUpgrade = function (id) {
    var u = G.upgradeById[id];
    if (!u || has(id) || !G.upgradeUnlocked(u) || S().crumbs < u.cost) return false;
    S().crumbs -= u.cost;
    S().upgrades[id] = true;
    return true;
  };

  // --- 材料（カスの 色）---
  // 2026-10-27 店の「まぜる」は なくした。STAGE が あがると その材料の 色の カスが まるめて 出るように なり、
  // ひきだしにも しまえる ように なる（s.mats は「見つけた 材料」。消しゴムに もどっても のこる）
  G.materialUnlocked = function (m) { return S().stage >= m.stage; };

  // いま つかえる 材料を「見つけた」ことにする。はじめて 見つけた 材料を かえす
  G.grantMaterials = function () {
    var out = [];
    K.data.materials.forEach(function (m) {
      if (G.materialUnlocked(m) && !S().mats[m.id]) { S().mats[m.id] = true; out.push(m); }
    });
    return out;
  };

  // 店で見せる どうぐ（持っている いちばん上の どうぐ＋つぎの1つ まで ぜんぶ）。その先の2つは かげ（シルエット）だけ見せる（クッキークリッカーと同じ「つぎは何？」）
  // 2026-12-22 前は「ひとつ前を 持っていれば 見せる」を 上から じゅんに 見ていたので、となりあう 2つの どうぐを どちらも 売りきると
  // その上の どうぐは 持っていても 店から きえて、買いたすことも 売ることも できなかった（ちょうせん「どうぐは3種類」で 先に すすめなくなった）
  G.LOCKED_AHEAD = 2;
  G.visibleBuildings = function () {
    var list = K.data.buildings;
    var last = 0; // 名前を 見せる いちばん上（持っている いちばん上の つぎ。なにも なければ 指）
    for (var i = 0; i < list.length; i++) if (S().buildings[list[i].id] > 0) last = i + 1;
    var out = [];
    for (var j = 0; j < list.length && j <= last + G.LOCKED_AHEAD; j++) out.push({ b: list[j], locked: j > last });
    return out;
  };

  K.game = G;
})(window.K = window.K || {});
