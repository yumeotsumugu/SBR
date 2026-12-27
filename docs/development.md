# SBR の開発

SBR を直す人向けの説明です。使い方は [README](../README.md) とマニュアルを見てください。
守るべきルールの詳細は [CLAUDE.md](../CLAUDE.md)、画面と機能の仕様は
[設計仕様書](sbr_session_board_and_record_specification.md) にあります。

## 準備

- Git と Node.js 24 を入れる。
- 初回だけ `npm ci` を実行する（検査と整形の道具が入る。SBR 本体の動作には不要）。

## フォルダ構成

```text
SBR/
├── SBR.html               本体（HTML・CSS・JavaScript をすべて含む）
├── manual/                使い方マニュアル（更新履歴・利用規約もここ）
├── assets/                バナーとアイコン
├── docs/                  設計仕様書と、この説明
├── README.md              利用者向けの案内
├── CLAUDE.md              開発ルール（AI と人の共通）
├── AGENTS.md              Claude Code 以外の AI 向けの入口
├── scripts/check.mjs      自動検査
├── package.json           開発用コマンド
├── _config.yml            公開サイトから開発用ファイルを除く設定
├── .claude/               Claude Code の設定・hook・/save スキル
└── .github/workflows/     push・PR 時の自動検査
```

## 変更から公開まで

1. `main` から作業用のブランチを作る。
2. 変更し、`SBR.html` をダブルクリックで開いて動作を確かめる。
3. `npm run check` と `npm run format:check` を通す（整形は `npm run format`）。
4. コミットして push し、PR を作る。Claude Code なら `/save` でまとめてできる。
5. GitHub の「検査」が緑になったらマージする。**`main` に入ると、そのまま公開される。**

利用者に見える変更では、`SBR.html` とマニュアルのバージョン・日付・更新履歴もそろえて更新する。

## データの保存

| 場所 | 内容 |
| --- | --- |
| localStorage `sbr6_b` | Board |
| localStorage `sbr6_sm` | シナリオメモ、共有の付箋・コメント、オリジナル表 |
| localStorage `sbr6_sc` | シナリオ |
| localStorage `sbr6_set` / `sbr6_d` | 設定 / ダイス |
| localStorage `sbr6_last` | 最後に開いた Board |
| localStorage `sbr6_backup` | バックアップのお知らせ用の日付（全データ出力には含めない） |
| IndexedDB `sbr_files` | PDF（`pdfs`）と立ち絵（`portraits`） |

`SBR.html` を直接開いた場合のデータの分かれ方（2026-12-27 に Windows で実測）:

| ブラウザ | 同じ場所に上書き | 別のフォルダに置く・フォルダ名を変える |
| --- | --- | --- |
| Chrome / Edge | 引き継ぐ | 引き継ぐ |
| Firefox | 引き継ぐ | **引き継がない**（元の場所に戻すと見える） |

`navigator.storage.persist()` は、直接開いた場合、Chrome と Edge では認められなかった（新しいプロファイルで確認）。
Firefox では、利用者が許可すれば有効になる。
