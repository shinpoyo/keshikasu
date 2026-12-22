// 状態・保存・書き出し・オフライン進行（企画書 11章、6-7）
(function (K) {
  'use strict';
  var KEY = 'keshikasu.save';
  var BROKEN_KEY = 'keshikasu.save.broken'; // 読みこめなかった セーブの ひかえ（load）
  var VERSION = 1;

  function fresh() {
    var b = {};
    K.data.buildings.forEach(function (x) { b[x.id] = 0; });
    var now = Date.now();
    return {
      v: VERSION,
      started: false,          // タイトルから はじめた
      named: false,
      name: '',
      tutorial: 0,             // 0: まだ / 1〜3: とちゅう / 9: おわり
      crumbs: 0,
      totalCrumbs: 0,          // この周の合計（だんかいを決める）
      allTimeCrumbs: 0,        // 全周の合計（かけらを決める）
      handmade: 0,             // この周に こすって えた合計
      buildings: b,
      produced: {},            // どうぐごとの これまでに だした つぶ（この周）
      upgrades: {},            // id: true
      trait: 'plain',
      stage: 1,                // この周で でるように なった だんかい
      tickets: 0,              // けしゴムの かみ（まるめる ガチャけん）。おかねでは かえない
      wear: 0,                 // いまの けしゴムを こすった かず（js/evolution.js life() で 1まい）
      dry: 0,                  // つづけて ダブった かず（天井）
      stamps: 0,               // ダブりで もらえる スタンプ（こうかん用）
      rollLog: [],             // さいきん まるめた けっか { id, n: 1=あたらしい }（あたらしい じゅん、12こ）
      mats: {},                // 見つけた ざいりょう id: true（STAGE で ふえる。消しゴムに もどっても のこる。js/shop.js grantMaterials）
      species: '1-plain',
      zukan: {},               // speciesId: { at: 日時, mat: 材料id }
      achievements: {},        // id: 日時
      cheated: null,           // ズルが ばれた { at, why }（js/guard.js）
      shards: 0,               // もっている かけら
      shardsEarned: 0,         // これまでに もらった かけら
      shardUpgrades: {},
      shardLevels: {},         // 終わりのない かけらの 強化の レベル（data/shardshop.js shardEndless）
      adBoost: { until: 0, next: 0 }, // CrazyGames 版の しばらく2倍（js/ads.js）
      missions: { slots: [], lvl: {}, done: 0, made: 0 }, // ミッション（js/missions.js）
      daily: { last: '', streak: 0 },                     // 毎日のごほうび（js/missions.js）
      drawer: { slots: [null, null, null, null, null, null], buffs: {}, gold: 0, harvests: 0 }, // ひきだし（js/drawer.js）。消しゴムにもどっても のこる
      mood: { praises: 0, blows: 0, idle: 0 }, // この周の記録（特別な進化）
      challenge: { on: null, start: 0, cleared: {}, best: {} }, // ちょうせん（js/challenge.js）。消しゴムにもどっても のこる
      incidents: {},           // もう おきた ふしぎなできごと id: { at, pick }（js/incidents.js）。消しゴムにもどっても のこる
      stats: {
        rubs: 0, rolls: 0, allHandmade: 0, golden: 0, guests: {}, playTime: 0, rebirths: 0,
        praises: 0, blows: 0, mixes: 0, sold: 0, maxBlowStreak: 0, maxIdle: 0,
        night: 0, rested: 0, erasers: 0, trades: 0, dups: 0, desked: {}, firstPlay: now, runStart: now
      },
      settings: { lang: K.defaultLang(), sound: true, bgm: true, volume: 0.8, notation: 'short', reduceMotion: false, dark: false },
      lastSave: now,
      lastTick: now
    };
  }

  // 古いデータや壊れたデータでも動くよう、足りない項目を補う
  function merge(base, data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return base;
    Object.keys(base).forEach(function (k) {
      if (!(k in data)) return;
      var bv = base[k], dv = data[k];
      if (bv && typeof bv === 'object') {
        // 入れものの 形が ちがう（null や、配列と 辞書の とりちがえ）ときは はじめの ままに する。
        // 前は null も 入って しまい、Object.keys(null) などで ゲームが 止まった
        if (!dv || typeof dv !== 'object' || Array.isArray(bv) !== Array.isArray(dv)) return;
        // buildings・settings・stats・mood は中身も補う。upgrades など辞書はそのまま
        if (k === 'buildings' || k === 'settings' || k === 'stats' || k === 'mood') base[k] = merge(bv, dv);
        else base[k] = dv;
      } else if (typeof bv === typeof dv) {
        base[k] = dv;
      }
    });
    return base;
  }

  // セーブ置き場: CrazyGames では そのセーブ機能、ほかは localStorage
  function box() { return (K.ads && K.ads.store && K.ads.store()) || localStorage; }

  function save() {
    K.state.lastSave = Date.now();
    try {
      K.state.sum = K.guard.sign(K.state);
      var json = JSON.stringify(K.state);
      box().setItem(KEY, json);
      // CrazyGames でも この ブラウザに 控えを のこす（セーブ機能が 使えない ときの ため）
      if (box() !== localStorage) { try { localStorage.setItem(KEY, json); } catch (e) { /* なし */ } }
      return true;
    } catch (e) {
      return false;
    }
  }

  // しるしが あわなくても 読みこむ（ズルは ゆるす）。ただし ばれた ことは のこる
  function checked(data) {
    var ok = K.guard.verify(data);
    var st = merge(fresh(), data);
    // 0.5 までの セーブ: いま まぜていた ざいりょうを もっている ことに して、かみを すこし くばる
    if (!('tickets' in data)) {
      K.data.materials.forEach(function (m) { if (m.trait === st.trait) st.mats[m.id] = true; });
      st.tickets = 3;
    }
    if (!ok && !st.cheated) st.cheated = { at: Date.now(), why: 'save' };
    return clean(st);
  }

  // こわれた・いじった セーブで 画面が うごかなく ならないよう、しらない カスの id を すてる
  function knownId(id) {
    if (typeof id !== 'string') return false;
    if (K.data.specials.some(function (x) { return x.id === id; })) return true;
    if (K.data.shapes.some(function (x) { return x.id === id; })) return true;
    var p = id.split('-'), n = Number(p[0]);
    return p.length === 2 && n % 1 === 0 && n >= 1 && n <= K.data.stages.length &&
      K.data.traits.some(function (t) { return t.id === p[1]; });
  }

  function clean(st) {
    var z = {};
    Object.keys(st.zukan || {}).forEach(function (id) {
      var e = st.zukan[id];
      if (knownId(id) && e && typeof e === 'object') z[id] = e;
    });
    st.zukan = z;
    st.rollLog = Array.isArray(st.rollLog) ? st.rollLog.filter(function (x) { return x && knownId(x.id); }) : [];
    if (!knownId(st.species)) st.species = '1-plain';
    if (!K.data.traits.some(function (t) { return t.id === st.trait; })) st.trait = 'plain';
    st.stage = Math.min(Math.max(Math.floor(st.stage) || 1, 1), K.data.stages.length);
    if (!K.hasLang(st.settings.lang)) st.settings.lang = K.defaultLang();
    return st;
  }

  function load() {
    var raw = null;
    try { raw = box().getItem(KEY); } catch (e) { raw = null; }
    // CrazyGames の セーブ機能を 使う前の セーブが あれば ひきつぐ
    if (!raw) { try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; } }
    if (!raw) return null;
    try { return checked(JSON.parse(raw)); } catch (e) { keepBroken(raw); return null; }
  }

  // 読みこめなかった セーブは すてずに とっておく（2026-12-22）。前は そのまま あたらしい ゲームを はじめて すぐ セーブし、
  // もとの セーブを うわがきして いたので もどせなかった（セーブを 読みかえる ところに まちがいが 1つ あると、みんなの セーブが きえる 形だった）。
  // もう とってある ときは そちらを のこす（読めない ことが つづいても、さいしょの 長く あそんだ セーブが のこるように）
  var broke = false;
  function keepBroken(raw) {
    broke = true;
    try { if (!localStorage.getItem(BROKEN_KEY)) localStorage.setItem(BROKEN_KEY, raw); } catch (e) { /* 保存できない環境 */ }
  }
  function brokenRaw() { try { return localStorage.getItem(BROKEN_KEY) || ''; } catch (e) { return ''; } }
  // とっておいた セーブを 書き出しの 文字に（ほかの 端末や 新しい 版で 読みこめる 形）
  function brokenText() {
    var raw = brokenRaw();
    if (!raw) return '';
    try { return 'KESHIKASU1:' + btoa(unescape(encodeURIComponent(raw))); } catch (e) { return raw; }
  }
  // とっておいた セーブを もういちど 読む（なおした 版なら 読めることが ある）。読めなければ null
  function loadBroken() {
    var raw = brokenRaw();
    if (!raw) return null;
    try { return checked(JSON.parse(raw)); } catch (e) { return null; }
  }
  function dropBroken() { try { localStorage.removeItem(BROKEN_KEY); } catch (e) { /* 保存できない環境 */ } }

  // セーブの書き出し（テキスト）。クッキークリッカーと同じく base64 の文字
  function exportText() {
    K.state.sum = K.guard.sign(K.state);
    var json = JSON.stringify(K.state);
    return 'KESHIKASU1:' + btoa(unescape(encodeURIComponent(json)));
  }

  function importText(text) {
    text = String(text || '').trim();
    if (text.indexOf('KESHIKASU1:') !== 0) return null;
    try {
      var json = decodeURIComponent(escape(atob(text.slice(11))));
      var data = JSON.parse(json);
      if (!data || typeof data !== 'object' || typeof data.crumbs !== 'number') return null;
      return checked(data);
    } catch (e) {
      return null;
    }
  }

  function reset() {
    try { box().removeItem(KEY); } catch (e) { /* 保存できない環境 */ }
    try { localStorage.removeItem(KEY); } catch (e) { /* 保存できない環境 */ }
    dropBroken(); // 「データを消す」は とっておいた セーブも 消す
  }

  // オフライン進行: 閉じていた間の /s × 割合（最大8時間）
  function offlineRate() {
    var s = K.state.shardUpgrades;
    if (s.offline80) return 0.8;
    if (s.offline50) return 0.5;
    if (s.offline20) return 0.2;
    return 0.1;
  }

  function offlineGain(now) {
    var away = Math.min((now - K.state.lastTick) / 1000, 8 * 3600);
    if (away < 60) return { sec: 0, gain: 0 };
    var gain = K.game.baseCps() * away * offlineRate();
    return { sec: away, gain: gain };
  }

  K.store = {
    fresh: fresh, save: save, load: load, reset: reset,
    exportText: exportText, importText: importText,
    loadFailed: function () { return broke; }, // この 起動で セーブを 読みこめなかった
    brokenText: brokenText, loadBroken: loadBroken, dropBroken: dropBroken,
    offlineGain: offlineGain, offlineRate: offlineRate, VERSION: VERSION
  };
})(window.K = window.K || {});
