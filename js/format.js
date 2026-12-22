// すうじの表記（K/M/B/T）。言語に関係なく共通（企画書 3-2）
(function (K) {
  'use strict';
  var UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

  function sig4(v) {
    // 有効数字4桁。1.234 / 56.78 / 912.3
    var d = v >= 100 ? 1 : v >= 10 ? 2 : 3;
    var s = v.toFixed(d);
    // 丸めで 桁が ふえたら 小数を 1つ へらす（9.9996 → 10.00、99.996 → 100.0）
    if (d > 1 && Number(s) >= Math.pow(10, 4 - d)) s = v.toFixed(d - 1);
    return s;
  }

  // 1.23e45 の かたち。丸めで 10.00 に なったら 桁を 上げる（9.999e9 → 1.00e10）
  function expo(n) {
    var e = Math.floor(Math.log10(n));
    var m = (n / Math.pow(10, e)).toFixed(2);
    if (Number(m) >= 10) { e++; m = (n / Math.pow(10, e)).toFixed(2); }
    return { m: m, e: e };
  }

  function trimZeros(s) {
    return s.indexOf('.') >= 0 ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
  }

  function comma(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  // n: 数, opts.decimals: 1,000,000 未満で小数を見せる桁数
  function fmt(n, opts) {
    opts = opts || {};
    if (!isFinite(n)) return '∞';
    var neg = n < 0;
    n = Math.abs(n);
    var out;
    if (n < 1e6) {
      var d = opts.decimals || 0;
      // 丸めて 1000 に なる ときは 小数を 出さない（1000 では なく 1,000 と 出す）
      if (d > 0 && n !== Math.floor(n) && Number(n.toFixed(d)) < 1000) {
        out = trimZeros(n.toFixed(d));
      } else {
        out = comma(Math.floor(n));
      }
    } else if (K.state && K.state.settings && K.state.settings.notation === 'sci') {
      var x = expo(n);
      out = trimZeros(x.m) + 'e' + x.e;
    } else {
      var tier = Math.floor(Math.log10(n) / 3);
      var v = n / Math.pow(1000, tier);
      var s = sig4(v);
      // 丸めで 1000.0 になったら単位を上げる
      if (Number(s) >= 1000) { tier++; v = v / 1000; s = sig4(v); }
      if (tier >= UNITS.length) {
        // 単位が たりない 大きさは 1.23e45 の かたち
        var y = expo(n);
        out = y.m + 'e' + y.e;
      } else {
        out = s + UNITS[tier];
      }
    }
    return (neg ? '-' : '') + out;
  }

  function perSec(n) {
    return fmt(n, { decimals: 1 }) + ' /s';
  }

  function duration(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return { h: h, m: m, s: s };
  }

  function clock(sec) {
    var d = duration(sec);
    return (d.h ? d.h + ':' + String(d.m).padStart(2, '0') : d.m) + ':' + String(d.s).padStart(2, '0');
  }

  function date(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
  }

  K.fmt = fmt;
  K.fmtPerSec = perSec;
  K.fmtDuration = duration;
  K.fmtClock = clock;
  K.fmtDate = date;
})(window.K = window.K || {});
