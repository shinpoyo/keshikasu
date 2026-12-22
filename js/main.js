// ゲームループ・入力・起動
(function (K) {
  'use strict';
  var M = {};
  var $ = function (id) { return document.getElementById(id); };
  var S = function () { return K.state; };
  var t = function (k, v) { return K.t(k, v); };
  var esc = function (s) { return K.ui.esc(s); };

  var IDLE_AFTER = 20;         // びょう。これより 何もしないと ひとりごと
  var REST_AFTER = 30 * 60;    // びょう。ひとやすみ
  var SAVE_EVERY = 30;         // びょう
  // びょう。タイマーが これより 長く 止まっていたら オフライン扱い。
  // 裏の タブは タイマーが 1ぷんに 1回に なる ことが あるので、それより ずっと 長く する（60 だと 全額と オフライン率を 行き来した）
  var OFFLINE_AFTER = 5 * 60;
  var BREAK_AFTER = 5 * 60;    // びょう。これより 長く はなれて いたら 休けいした ことに する（ひとやすみの 30ぷんを 数えなおす）
  var running = false;
  var lastTick = Date.now();
  var saveAcc = 0, achAcc = 0, idleSayAt = 0, idleStart = Date.now();

  function now() { return Date.now(); }

  function markAction() {
    K.rt.lastAction = now();
    idleStart = now();
    idleSayAt = 0;
  }

  // ひとやすみの 30ぷんを はじめから 数えなおす（長く はなれて いた とき）
  function restartSession() {
    K.rt.sessionStart = now();
    K.rt.restShown = false;
  }

  // ---------- ロジック ----------
  function tick() {
    var n = now();
    var dt = (n - lastTick) / 1000;
    lastTick = n;
    if (dt <= 0) return;
    if (K.ads && K.ads.playing) { S().lastTick = n; return; } // 広告の 間は 止める（その間の ぶんは もらわない）
    // 長く止まっていたら（タブが眠っていた等）オフライン扱い
    if (dt > OFFLINE_AFTER) {
      S().lastTick = n - dt * 1000;
      offlineCheck(true);
      S().lastTick = n;
      if (dt > BREAK_AFTER) restartSession();
      return;
    }
    var s = S();
    s.lastTick = n;
    var cps = K.game.cps();
    if (cps > 0) { K.game.earn(cps * dt, false); K.game.addProduced(dt * K.game.cpsMult()); }
    s.stats.playTime += dt;
    var band = Math.floor(Math.log10(Math.max(1, s.totalCrumbs)) / 3);
    if (K.rt.band == null) K.rt.band = band;
    else if (band > K.rt.band) { K.rt.band = band; K.sound.play('milestone'); }

    // 放置
    var idle = (n - K.rt.lastAction) / 1000;
    if (idle > IDLE_AFTER) {
      s.mood.idle += dt;
      s.stats.maxIdle = Math.max(s.stats.maxIdle, (n - idleStart) / 1000);
      if (!idleSayAt || n > idleSayAt) {
        K.ui.say(K.news.monologue('idle'));
        idleSayAt = n + 25000 + Math.random() * 15000;
      }
    }
    if (new Date().getHours() < 5) s.stats.night = 1;

    // こする はやさ（あつあつ）
    K.rt.rubTimes = K.rt.rubTimes.filter(function (x) { return n - x < 1000; });

    K.guest.update();
    K.incident.update();
    sandTick(dt);
    dendoTick(dt);
    K.evo.check();
    var cl = K.challenge.check();
    if (cl) {
      K.ui.toast('<b>' + esc(t('challengeClear', { n: K.L(cl.ch.name) })) + '</b> ' + esc(t('challengeClearTime', { v: K.challenge.fmtTime(cl.time) })) + (cl.first ? ' ' + esc(t('challengeClearReward')) : ''));
      K.sound.play('achievement');
    }
    while (K.evo.unlocked.length) {
      // いくつも 上がった ときは 1回に まとめる（紙は 上がった ぶん ぜんぶ、ぶたいは いまの もの）
      var up = K.evo.unlocked.shift();
      K.ui.toast('<b>' + esc(t('tierUnlocked', { n: up.to })) + '</b> ' + esc(t('ticketGift', { n: K.evo.TIER_TICKETS * (up.to - up.from) })));
      var sc = K.sceneFor(up.to);
      if (sc.from > up.from) K.ui.toast(esc(t('sceneChanged', { s: K.L(sc.name) })));
      K.sound.play('tier');
    }
    // STAGE が あがって あたらしい 色の カスが 出るように なったら しらせる
    var newMats = K.game.grantMaterials();
    if (newMats.length) {
      K.ui.toast(esc(t('mixedToast', { t: newMats.map(function (m) { return K.L(K.evo.traitById[m.trait].name); }).join(K.lang() === 'ja' ? '・' : ', ') })));
    }

    achAcc += dt;
    if (achAcc >= 1 && !K.screens.evoOpen()) { // 演出の あいだは まつ（「変な形」などの おしらせで 先に 答えが 分かって しまう）
      achAcc = 0;
      K.guard.check();
      var got = K.achieve.check();
      // 一度に たくさん とれたら 1つに まとめる
      if (got.length > 2) K.ui.toast('<span>' + esc(t('achGotMany', { n: got.length })) + '</span>');
      else got.forEach(function (a) {
        K.ui.toast(K.screens.achCell(a, 16) + '<span>' + esc(t('achGot')) + ' <b>' + esc(K.L(a.name)) + '</b></span>');
      });
      if (got.length) K.sound.play('achievement');
      K.missions.tick();
      if (got.length) K.ui.renderDesk(true);
    }

    // ひとやすみ（30ぷん つづけて あそんだ）。裏に して いる 間は 数えない（もどった ときに ずらす: bindGlobal）
    if (!K.rt.restShown && !document.hidden && (n - K.rt.sessionStart) / 1000 > REST_AFTER && !K.screens.isOpen() && !K.screens.evoOpen()) {
      K.rt.restShown = true;
      K.screens.open('rest');
    }

    saveAcc += dt;
    if (saveAcc >= SAVE_EVERY) { saveAcc = 0; K.store.save(); }
  }

  // ---------- 表示 ----------
  var lastRender = 0;
  function frame(ts) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (ts - lastRender < 66) return; // 15fps で十分
    lastRender = ts;
    openReveal(); // ずかんの こうかん（まるめた ときは roll が すぐ ひらく）
    if (K.screens.evoHiding()) return; // 演出で 見せるまで 下の 画面は そのまま（新しい カスが 先に 見えて しまうので）
    K.ui.renderCounts();
    K.ui.renderKasu();
    K.ui.renderShop();
    K.ui.renderBldStats();
    K.ui.renderDesk();
    K.ui.renderGacha();
    K.ui.renderGuest();
    K.ui.renderIncident();
    K.ui.renderBuff();
    K.screens.coachTick();
  }

  // まって いる 演出を 1つ ひらく。前の 演出が まだ ひらいて いたら、とじた あとに frame が ひらく
  function openReveal() {
    if (!K.evo.queue.length || K.screens.evoOpen()) return;
    var ev = K.evo.queue.shift();
    K.screens.showEvolution(ev, function () {
      if (ev.onShow) ev.onShow();
      K.ui.renderShop(true); // ずかんが ふえて /s が かわった
    });
  }

  // ---------- 入力 ----------
  // こするのは 消しゴム。カスを こすっても カスは でない
  // 1びょうに 20かい より はやい こするは かぞえない（オートクリッカー対策。ほかの ズル対策は js/guard.js）
  var RUB_GAP = 1000 / 20;
  var lastRubAt = 0;

  function rub(x, y) {
    var s = S();
    var n = now();
    if (n < K.rt.blownUntil) return;
    if (n - lastRubAt < RUB_GAP) return;
    lastRubAt = n;
    var p = K.game.clickPower();
    if (K.rt.kadoLeft > 0) { p *= K.rt.kadoMult || 10; K.rt.kadoLeft--; } // ほし形消しゴム
    if (K.game.buffActive('dendo')) p *= K.rt.dendoMult || 3;              // 電動けしゴム
    var g = K.guest.onRub(p);                             // ねりけし・ロケット・ジャンボ
    p += g.bonus;
    K.game.earn(p, true);
    s.stats.rubs++;
    K.rt.rubTimes.push(n);
    K.rt.maxRubRate = Math.max(K.rt.maxRubRate, K.rt.rubTimes.length);
    K.rt.blowStreak = 0;
    markAction();
    var er = $('eraser-btn');
    var sh = document.querySelector('.eraser-shadow');
    [er, sh].forEach(function (el) { el.classList.remove('rubbing'); void el.offsetWidth; el.classList.add('rubbing'); });
    var ka = $('kasu');
    setTimeout(function () { ka.classList.remove('gain'); void ka.offsetWidth; ka.classList.add('gain'); }, 260);
    // れんぞくで こすると だんだん 気持ちよく（数字が 大きく、音が 高く）
    K.rt.combo = n - (K.rt.comboAt || 0) < 600 ? Math.min((K.rt.combo || 0) + 1, 40) : 1;
    K.rt.comboAt = n;
    K.ui.floatNum(x, y, '+' + K.fmt(p, { decimals: 1 }), K.rt.combo);
    K.ui.rubFx(K.rt.combo);
    var cn = $('crumbs'); cn.classList.remove('bump'); void cn.offsetWidth; cn.classList.add('bump');
    if (!g.sticky) K.rt.mess = Math.min((K.rt.mess || 0) + 1, K.game.MESS_MAX);
    if (g.pop) {
      K.game.earn(g.pop, false);
      K.ui.rocketPop(g.pop, g.big);
    }
    if (g.jumbo) {
      K.game.earn(g.jumbo, false);
      K.ui.floatNum(x, y - 28, '+' + K.fmt(g.jumbo));
    }
    wear();
    K.sound.play('rub', { combo: K.rt.combo });
    if (Math.random() < 0.015) K.ui.say(K.news.monologue('rub'));
  }

  // けしゴムが へる。すなけしが きている あいだは 2ばい はやい（★5 なら 3ばい）。はやく へると 紙が はやく たまる
  function wear() {
    var times = K.game.buffActive('sand') ? K.rt.sandWear || 2 : 1;
    for (var i = 0; i < times; i++) if (K.evo.wear()) K.ui.eraserDone();
    K.ui.renderEraser();
  }

  // すなけし: 1びょうに 20かい じどうで こする（ごしごし 速く 見えるように 2かいに 1かい うごかす）
  var SAND_RATE = 20;
  var sandAcc = 0, sandN = 0;
  function sandTick(dt) {
    if (!K.game.buffActive('sand')) { sandAcc = 0; return; }
    sandAcc += Math.min(dt, 1) * SAND_RATE; // 裏の タブで 間が あいても 1回に 1びょうぶんまで（何千回も まとめて こすらない）
    while (sandAcc >= 1) {
      sandAcc -= 1;
      var p = K.game.clickPower();
      K.game.earn(p, false);
      if (!K.game.buffActive('neri')) K.rt.mess = Math.min((K.rt.mess || 0) + 1, K.game.MESS_MAX);
      if (++sandN % 2 === 0) {
        wear(); // へる はやさは まえ（1びょうに 10かい）と おなじ
        var er = $('eraser-btn');
        er.classList.remove('rubbing'); void er.offsetWidth; er.classList.add('rubbing');
        K.ui.rubFx();
        if (sandN % 4 === 0) {
          var st = $('kasu-stage').getBoundingClientRect(), eb = er.getBoundingClientRect();
          K.ui.floatNum(eb.left - st.left + eb.width * (0.2 + Math.random() * 0.6), eb.top - st.top + eb.height * 0.6, '+' + K.fmt(p, { decimals: 1 }));
        }
      }
    }
  }

  // 電動けしゴム: おしっぱなしの あいだ 1びょうに 10かい こする
  var press = null, dendoAcc = 0;
  function dendoTick(dt) {
    if (!press || !K.game.buffActive('dendo')) { dendoAcc = 0; return; }
    dendoAcc += Math.min(dt, 1) * 10;
    while (dendoAcc >= 1) { dendoAcc -= 1; lastRubAt = 0; rub(press.x, press.y); }
  }

  // こする はんていは つくえ ぜんたい（消しゴムでも カスでも 紙でも）。ずっと タップするので ゆるく
  function bindKasu() {
    var btn = $('eraser-btn');
    var stage = $('kasu-stage');
    var drag = null; // { x: さいごの x, dir: うごいている むき, run: その むきに うごいた きょり }
    var at = function (e) {
      var r = stage.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    stage.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || !e.isTrusted) return;
      e.preventDefault();
      K.sound.unlock();
      var p = at(e);
      rub(p[0], p[1]);
      drag = { x: e.clientX, dir: 0, run: 0 };
      press = { x: p[0], y: p[1] };
      dendoAcc = 0;
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* なし */ }
    });
    // おしたまま 左右に うごかしても こすれる（むきが かわるたびに 1かい）
    stage.addEventListener('pointermove', function (e) {
      if (!drag || !e.isTrusted) return;
      var pp = at(e);
      press = { x: pp[0], y: pp[1] };
      var d = e.clientX - drag.x;
      drag.x = e.clientX;
      if (!d) return;
      var dir = d > 0 ? 1 : -1;
      if (dir !== drag.dir) {
        if (drag.run >= 8) { var p = at(e); rub(p[0], p[1]); }
        drag.dir = dir; drag.run = 0;
      }
      drag.run += Math.abs(d);
    });
    var end = function () { drag = null; press = null; };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    // キーボード（Enter / Space）
    btn.addEventListener('click', function (e) {
      if (e.detail !== 0 || !e.isTrusted) return;
      var r = stage.getBoundingClientRect();
      rub(r.width * 0.7, r.height * 0.35);
    });
    stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  var shyTimer = 0;
  function praise() {
    var s = S(), n = now();
    if (n < K.rt.praiseReadyAt) return;
    // 30びょう ごきげん（/s ×1.5）。つぎに ほめられるのは 60びょう ご（ずっと おしっぱなしに ならないように）
    var cd = K.game.hasShard('praiseFast') ? 40 : 60;
    K.rt.praiseUntil = n + 30000;
    K.rt.praiseReadyAt = n + cd * 1000;
    s.mood.praises++;
    s.stats.praises++;
    K.rt.blowStreak = 0;
    markAction();
    var btn = $('kasu');
    btn.classList.remove('shy'); void btn.offsetWidth; btn.classList.add('shy');
    // もじもじ が おわったら クラスを はずす（のこっていると ふいても とばなかった）
    clearTimeout(shyTimer);
    shyTimer = setTimeout(function () { btn.classList.remove('shy'); }, 900);
    K.ui.say(K.news.monologue('praise'));
    K.sound.play('praise');
  }

  // ふく: こすって ちらかった つぶを ふきあつめて まとめて もらう。3びょう カスが とんでいって こすれない
  function blow() {
    var s = S();
    if (now() < K.rt.blownUntil) return;
    K.rt.blownUntil = now() + 3000;
    var gain = K.game.blowGain();
    K.rt.mess = 0;
    if (gain > 0) {
      K.game.earn(gain, true);
      var r = $('kasu-stage').getBoundingClientRect();
      K.ui.floatNum(r.width * 0.5, r.height * 0.3, '+' + K.fmt(gain, { decimals: 1 }));
    }
    K.ui.blowMess();
    s.mood.blows++;
    s.stats.blows++;
    K.rt.blowStreak++;
    s.stats.maxBlowStreak = Math.max(s.stats.maxBlowStreak, K.rt.blowStreak);
    markAction();
    var btn = $('kasu');
    btn.classList.remove('blown', 'shy', 'gain'); void btn.offsetWidth; btn.classList.add('blown');
    K.sound.play('blow');
    setTimeout(function () { btn.classList.remove('blown'); K.ui.say(K.news.monologue('blow')); }, 3000);
  }

  function bindShop() {
    $('shop-list').addEventListener('click', function (e) {
      var info = e.target.closest('[data-info]');
      if (info) {
        var iid = info.getAttribute('data-info');
        K.ui.openInfo = K.ui.openInfo === iid ? null : iid;
        K.ui.renderShop(true);
        return;
      }
      var el = e.target.closest('.bld[data-b]');
      if (!el) return;
      var id = el.getAttribute('data-b');
      markAction();
      var sell = K.ui.mode === 'sell';
      var amount = K.ui.amountFor(id);
      var ok = sell ? K.game.sell(id, amount) : K.game.buy(id, amount);
      if (!ok) { K.sound.play('deny'); return; }
      K.sound.play(sell ? 'sell' : 'buy', { n: amount });
      if (K.ui.mode === 'buy' && Math.random() < 0.3) K.ui.say(K.news.monologue('buy'));
      K.ui.renderShop(true);
      K.ui.renderDesk(true);
      var again = document.querySelector('.bld[data-b="' + id + '"]');
      if (again) again.classList.add('bump');
    });
    // PC: どうぐに カーソルを のせると くわしい 数字（クッキークリッカーと おなじ）
    $('shop-list').addEventListener('mouseover', function (e) {
      var el = e.target.closest('.bld[data-b]');
      if (el) K.ui.showTip(el.getAttribute('data-b'));
      else K.ui.hideTip();
    });
    $('shop-list').addEventListener('mouseleave', function () { K.ui.hideTip(); });
    $('up-grid').addEventListener('mouseover', function (e) {
      var el = e.target.closest('.up[data-up]');
      if (el) K.ui.showUpTip(el.getAttribute('data-up'));
      else K.ui.hideTip();
    });
    $('up-grid').addEventListener('mouseleave', function () { K.ui.hideTip(); });
    $('up-grid').addEventListener('click', function (e) {
      var el = e.target.closest('[data-up]');
      if (!el) return;
      var id = el.getAttribute('data-up');
      K.ui.selUpgrade = K.ui.selUpgrade === id ? null : id;
      K.ui.renderShop(true);
    });
    $('up-detail').addEventListener('click', function (e) {
      var el = e.target.closest('[data-buy-up]');
      if (!el) return;
      markAction();
      if (!K.game.buyUpgrade(el.getAttribute('data-buy-up'))) { K.sound.play('deny'); return; }
      {
        K.sound.play('upgrade');
        K.ui.selUpgrade = null;
        K.ui.renderShop(true);
        K.ui.renderDesk(true);
      }
    });
    $('bulk').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-bulk')) K.ui.bulk = b.getAttribute('data-bulk') === 'max' ? 'max' : +b.getAttribute('data-bulk');
      if (b.hasAttribute('data-mode')) K.ui.mode = b.getAttribute('data-mode');
      K.ui.renderShop(true);
    });
  }

  // まるめる: マシンの つまみを まわしてから けっかを だす
  function roll() {
    if (K.screens.evoOpen() || K.ui.rolling || (S().tickets || 0) < 1) return;
    markAction();
    K.ui.rolling = true;
    var m = $('gacha-machine');
    m.classList.remove('turning'); void m.offsetWidth; m.classList.add('turning');
    K.sound.play('roll');
    setTimeout(function () {
      K.ui.rolling = false;
      m.classList.remove('turning');
      var r = K.evo.roll();
      if (!r) return;
      var show = function () { K.ui.showRollResult(r); K.ui.renderKasu(); K.ui.renderGacha(true); };
      if (r.isNew) { // けっかは 演出で カスを 見せた ときに 出す
        K.evo.queue[K.evo.queue.length - 1].onShow = show;
        openReveal();
        return;
      }
      show();
      K.sound.play('rollDup');
    }, K.ui.calm() ? 0 : 800);
  }

  function bindGlobal() {
    // さいしょの タップで 音を 出せるように する（BGM も ここで はじまる）。ボタンには かるい 音
    document.addEventListener('pointerdown', function (e) {
      K.sound.unlock();
      var b = e.target.closest && e.target.closest('.navbtn, .tabs button, .seg button, .btn, .chip, .switch, .link-btn, button[data-tab], button[data-mid]');
      if (b && !b.disabled && !b.closest('.bld, #roll-btn')) K.sound.play(b.classList.contains('switch') ? (b.getAttribute('aria-checked') === 'true' ? 'off' : 'on') : 'tap');
    }, true);
    $('roll-btn').onclick = roll;
    $('kasu-pet').onclick = function () { K.screens.naming('later'); };
    $('mission').onclick = function () { K.screens.open('missions'); };
    $('praise-btn').onclick = praise;
    $('blow-btn').onclick = blow;
    $('ad-btn').onclick = function () { if (K.ads.canAd() && K.ads.boostWait() <= 0) K.screens.open('adBoost'); };
    ['guest', 'guest-gold'].forEach(function (elId) {
      $(elId).onclick = function () {
        var r = K.guest.click(elId === 'guest-gold');
        if (!r) return;
        markAction();
        K.ui.guestUsed(r);
      };
    });
    $('incident').onclick = function () { if (K.incident.current) { markAction(); K.screens.open('incident'); } };
    document.addEventListener('click', function (e) {
      var o = e.target.closest('[data-open]');
      if (o) {
        var name = o.getAttribute('data-open');
        if (K.screens.isOpen()) K.screens.close();
        K.screens.open(name);
        return;
      }
      var mid = e.target.closest('[data-mid]');
      if (mid) { K.ui.setMid(mid.getAttribute('data-mid')); return; }
      var tab = e.target.closest('[data-tab]');
      if (tab) { K.ui.setTab(tab.getAttribute('data-tab')); return; }
      if (e.target.closest('[data-close]')) K.screens.close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && K.screens.isOpen()) K.screens.close();
      if (e.key === 'Tab' && K.screens.isOpen()) K.screens.trapTab(e);
    });
    window.addEventListener('pagehide', function () { K.store.save(); });
    var hiddenAt = document.hidden ? now() : 0;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { K.store.save(); hiddenAt = now(); }
      else if (hiddenAt) {
        // 裏に して いた 時間は ひとやすみの 30ぷんに 数えない。長かったら 休けいした ことに する
        var away = now() - hiddenAt;
        hiddenAt = 0;
        if (away / 1000 > BREAK_AFTER) restartSession(); else K.rt.sessionStart += away;
      }
      if (!$('screen-game').hidden) { if (document.hidden) K.ads.gameplayStop(); else K.ads.gameplayStart(); }
    });
    window.addEventListener('resize', function () { K.ui.placeForWidth(); K.ui.renderShop(true); });
    watchUpdate();
  }

  // セーブに 入らない こうかが ついているか（ゲストけしゴム・ほめる）。読みなおすと 消えて しまう
  function effectsOn() {
    var r = K.rt, n = now();
    if (n < (r.praiseUntil || 0)) return true;
    if (r.kadoLeft > 0 || (r.rocket && r.rocket.left > 0) || (r.jumbo && r.jumbo.left > 0)) return true;
    return Object.keys(r.buffs || {}).some(function (id) { return n < r.buffs[id].until; });
  }

  // ---------- 新しい版に 自動で 切りかえる ----------
  // スマホの ブラウザは 開いたままの タブを 何日も 古い版の まま 残すことが ある（2026-11-09 直したはずの 見切れが 出ていた）。
  // タブに もどってきた ときと 起動した ときに サーバーの index.html を 見て、版が 新しければ セーブして 読みなおす。
  // CrazyGames は むこうが 版を 管理するので しない。
  function watchUpdate() {
    if (K.ads.wanted || !/^https?:$/.test(location.protocol)) return;
    var link = document.querySelector('link[href*="style.css?v="]');
    var mine = link && (link.getAttribute('href').match(/\?v=([\d.]+)/) || [])[1];
    if (!mine) return;
    var lastCheck = 0;
    function check() {
      if (Date.now() - lastCheck < 60 * 1000) return;
      lastCheck = Date.now();
      fetch(location.pathname + '?u=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
        var m = html.match(/style\.css\?v=([\d.]+)/);
        if (!m || m[1] === mine) return;
        // ゲストけしゴムの こうかなどは セーブに 入らないので、ついている 間は 読みなおさない（つぎに もどった ときに また 見る）
        if (effectsOn()) { lastCheck = 0; return; }
        try { if (sessionStorage.getItem('keshikasu.reloadedFor') === m[1]) return; sessionStorage.setItem('keshikasu.reloadedFor', m[1]); } catch (e) { /* なし */ }
        if (K.state) K.store.save();
        location.reload();
      }).catch(function () { /* オフラインなど */ });
    }
    check();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  }

  // ---------- オフライン ----------
  function offlineCheck(fromTick) {
    var o = K.store.offlineGain(now());
    if (o.gain <= 0) return false;
    K.game.earn(o.gain, false);
    K.game.addProduced(o.sec * K.store.offlineRate());
    S().lastTick = now();
    lastTick = now();
    var show = function () {
      K.screens.welcome(o.sec, o.gain, function () { K.ui.say(t('welcomeLine')); });
    };
    if (fromTick) { if (!K.screens.isOpen()) show(); } else show();
    return true;
  }

  // ---------- 画面の切りかえ ----------
  M.enterGame = function () {
    var s = S();
    s.started = true;
    if (!s.zukan[s.species]) K.evo.register(s.species);
    K.screens.show('screen-game');
    K.ui.renderAll();
    K.ui.setTab('kasu');
    K.ui.setMid('desk');
    K.ui.nextNews();
    markAction();
    K.rt.sessionStart = now();
    K.ads.gameplayStart();
    if (!running) {
      running = true;
      lastTick = now();
      setInterval(tick, 100);
      requestAnimationFrame(frame);
      bindKasu();
      bindShop();
    }
    if (!K.guest.nextAt) K.guest.schedule();
    offlineCheck(false);
    s.lastTick = now();
    K.screens.coach();
    K.store.save();
  };

  M.applySettings = function () {
    var st = S().settings;
    document.documentElement.setAttribute('data-theme', st.dark ? 'dark' : 'light');
    document.documentElement.classList.toggle('reduce-motion', !!st.reduceMotion);
    K.sound.apply();
    document.querySelector('meta[name="theme-color"]').setAttribute('content', st.dark ? '#22211F' : '#F6F1E7');
    K.store.save();
    if (!$('screen-game').hidden) {
      K.ui.renderAll();
      K.ui.nextNews();
      K.screens.coach();
      if (K.ui.tab === 'menu') K.screens.renderMenu();
    }
  };

  // セーブを 入れかえる（書き出した 文字や とっておいた セーブから）。ことばが かわる ことが あるので、
  // その ことばを 読みこんでから 描きなおす。done は 描きなおした あと
  M.loadState = function (data, done) {
    K.state = data;
    K.store.save();
    K.loadLang(K.lang(), function () {
      K.ui.applyStatic();
      M.applySettings();
      if (done) done();
    });
  };

  M.hardReset = function () {
    K.store.reset();
    K.state = K.store.fresh();
    location.reload();
  };

  // ---------- 起動 ----------
  function boot() { K.ads.init(start); }

  function start() {
    var saved = K.store.load();
    K.state = saved || K.store.fresh();
    K.loadLang(K.lang(), function () { begin(saved); });
  }

  function begin(saved) {
    M.applySettings();
    bindGlobal();
    K.ui.placeForWidth();
    K.ui.applyStatic();
    // タイトルを はさまず すぐ 遊ぶ（名前は チュートリアルの あと、または 名前を タップして）
    S().started = true;
    M.enterGame();
    // セーブを 読みこめなかった ときは、とっておいた ことを セーブの 画面で しらせる（js/state.js load）
    if (K.store.loadFailed()) K.screens.open('save');
    K.ads.loaded();
    // デバッグ用（コンソールから K.debug.give(1e9) など）。つかうと ズルの じっせきが つく
    K.debug = {
      give: function (n) { K.guard.flag('debug'); K.game.earn(n, false); },
      golden: function () { K.guard.flag('debug'); K.guest.spawnNow('golden'); },
      guest: function (id) { K.guard.flag('debug'); K.guest.spawnNow(id); },
      skipTutorial: function () { S().tutorial = 9; K.screens.coach(); }
    };
  }

  K.main = M;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.K = window.K || {});
