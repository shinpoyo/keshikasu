# 引き継ぎメモ（2026-12-22 更新。最初の版は 2026-09-29）

新しいスレッドや Claude Code でつづきを始めるときは、まずこのファイルと `CLAUDE.md` を読んでください。

## いまの状態
- ゲーム: 「けしカス」（消しゴムのカスを育てるクリッカー）。子ども向け、クッキークリッカーがお手本。
- 版: `index.html` の `?v=` と `js/screens.js` の `VERSION`（そろえて上げる。せっていの いちばん下に 出る）
- 公開: GitHub Pages（main の / (root)、shinpoyo.github.io/keshikasu）。ひらいたままの タブは 新しい版が 出ると 自動で 読みなおす（`js/main.js` の `watchUpdate`）
- **いまの 仕様は コードと 作業履歴が 正**。`docs/spec.md` は 最初の 企画書（v3: どうぐ12・56しゅるい・広告なし）の ままで、そのあと ふえた もの（どうぐ24・STAGE 8・97しゅるい・かたちカス・ゲストけしゴム・ひきだし・ちょうせん・ミッション・9言語 など）は `docs/worklog/` に 書いてある
- 作業履歴: `docs/worklog/`（作業ごとに1ファイル、書き方は `docs/worklog/README.md`。2026-09-30 までは `docs/worklog.md`）
- デザイン: `design/*.dc.html`（最初の 22画面）。いまの 見た目は `css/` が 正
  - デザインキャンバス: https://claude.ai/artifact/Bk1CgW2k5jTsoFFaUXVGR5
  - カスの絵: `design/art/`（`make.py` / `strand.py` で SVG 生成、STAGE 6・7 と特別種は `special.py`）→ `art/`
  - おじいちゃんの絵: `design/art/grandpa.py`（やさしい顔版）
- セーブ: ブラウザの localStorage（キー `keshikasu.save`、チェックサムつき）。クッキーではない。読みこめなかった セーブは `keshikasu.save.broken` に とっておき、セーブの 画面に 出す
- ことば: 9言語。ja・en は `data/i18n/ja.js`・`en.js` と data の `{ ja, en }`。ほかの 7言語は `tools/i18n/<lang>.json` → `tools/build-i18n.py`（くわしくは `CLAUDE.md`）
- CrazyGames 版の しくみ（`js/ads.js`・`tools/build-crazygames.py`）も のこっている

## 決まっていること
- ブラウザの静的サイト（HTML / CSS / vanilla JS）。ビルド不要、`index.html` をブラウザで開けば動く
- 数字は K / M / B / T 表記（日本語の単位は使わない）、ひらがな中心
- カスはリアル寄りのイラスト、UI はフラット
- 作業履歴はマークダウンで残す。回答は日本語

## コードの地図
- `js/main.js` ゲームループ・入力・起動・自動の更新 / `js/ui.js` メイン画面の表示 / `js/screens.js` なまえ・ダイアログ・しんかの演出
- `js/shop.js` 値段・/s・アップグレード・売る / `js/evolution.js` しんか・ずかん・まるめる（ガチャ） / `js/guest.js` ゲストけしゴム（ゴールデンも）
- `js/ascend.js` 消しゴムに もどる（転生）・かけらの おみせ / `js/state.js` 保存・読みこみ / `js/guard.js` ズルの 見はり
- `js/achieve.js` じっせき / `js/missions.js` ミッション・毎日の ごほうび / `js/drawer.js` ひきだし / `js/challenge.js` ちょうせん / `js/incidents.js` ふしぎなできごと / `js/news.js` ニュース・ひとりごと
- `js/sound.js` 音（Web Audio で 合成）/ `js/art.js` SVG の 絵 / `js/format.js` 数の 表記 / `js/i18n.js` ことば / `js/ads.js` CrazyGames 版の 広告
- 数値や文章は `data/`（どうぐ・アップグレード・しゅるい・ニュース・ひとりごと・ゲスト・できごと・じっせき・かけらの おみせ・画面の文字）
- ブラウザのコンソールで `K.debug.give(1e9)`（つぶを ふやす）、`K.debug.golden()`（ゴールデンを 出す）、`K.debug.guest(id)`。この3つは ズルの じっせきが つく。`K.debug.skipTutorial()` は つかない

## つぎにやること
- 2026-12-22 の レビューで のこした もの:
  - どうぐの 値段の バランス（てんき → おんがく が 119倍で 序盤に 壁。遊んで たしかめて から）
  - Google Fonts を 同梱するか（日本語の フォントは 大きいので、文字を しぼるか どうかを きめてから）
  - ずかん 90しゅの じっせき「カスの大神様」: STAGE 8 で ぜんぶが 97しゅに なったので「ぜんぶ」では なくなった（しょうごうの カスの大神様は 97しゅ）。97 に するか きめる
