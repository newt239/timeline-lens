# Timeline Lens

Google マップのタイムラインのエクスポートをブラウザの中だけで解析し、日・週・月単位の統計と地図で振り返るツールです。AI に相談するときは、指定した期間に入る元データをそのままの JSON 構造で書き出し、不要なキーだけを除外できます。

## プライバシー

- ファイルは Web Worker でストリームとして読み込み、必要な配列だけを要素ごとに解析します。巨大な `rawSignals` などは保持しないため、スマホでも数百 MB のファイルを扱えます。サーバーや外部 API にデータを送る処理はありません
- 本番では Content-Security-Policy で `connect-src 'self'` を指定し、他オリジンへの通信をブラウザ側でも禁止しています。ヘッダーはビルド時に `vite.config.ts` から `dist/_headers` として出力し、デプロイプレビューだけ Netlify のツールバー用に `frame-src https://app.netlify.com` を許可しています。地図タイルの利用規約に合わせて Referrer-Policy は `strict-origin-when-cross-origin` にしています
- 例外は地図タイルの画像で、表示中の範囲のタイルを OpenStreetMap (`tile.openstreetmap.org`) から取得します
- 読み込んだデータはこの端末の IndexedDB にだけ保存し、「データを消去」で削除できます。滞在 (`visits`)・移動 (`activities`)・軌跡 (`paths`)・元データ (`records`) をストアに分け、開始時刻の `start` インデックスで期間を指定して読み出します

## 対応しているファイル

| 形式                         | 入手方法                                                                                                  | 備考                                                     |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 端末のタイムライン (Android) | 設定 → 位置情報 → 位置情報サービス → タイムライン →「タイムライン データをエクスポート」(`Timeline.json`) | `semanticSegments` を使用。場所の名前は含まれない        |
| 端末のタイムライン (iOS)     | Google マップのタイムライン設定からエクスポート                                                           | セグメントの配列                                         |
| Takeout (旧形式)             | Google Takeout の `Semantic Location History/年/年_月.json`                                               | 複数ファイルをまとめて読み込める。名前・住所・経路を含む |

`Records.json` (生の位置履歴) には未対応です。

## 機能

ページは「概要」(`/`)・「場所」(`/places`)・「再生」(`/replay`)・「出力」(`/export`) に分かれ、期間と読み込んだデータはページ間で共通です。

- 期間の指定。開始日と終了日をそれぞれのカレンダーで選ぶか、「1日」「1ヶ月」「1年」「全期間」でデータのある最新の日までの範囲に切り替える
- 概要: 訪問件数・滞在時間・移動距離・移動時間の合計と、Leaflet + OpenStreetMap の地図
  - 移動の線は間引かず、`timelinePath` の点と `rawSignals` の位置 (誤差 200m 以内) のうち、移動の時間内にあるものをつないで描く
  - 続く2点が 0.5 度より離れている区間は、大圏航路に沿った点で埋めて描く。180 度の経線をまたぐ区間は直線のまま
  - 移動の終点と次の移動の始点が 300m 以上離れていて、間の時間でその距離を移動できるときは、大圏航路でつないで灰色の点線で描く。再生では「記録なし」の区間として灰色の線でつなぐ。つなぐ条件は前後の速いほうの移動手段で決め、空白の上限は徒歩と自転車が 6 時間、飛行機が 48 時間、それ以外が 12 時間
- 場所: よく滞在した場所、移動手段ごとの距離と時間、日・週・月ごとのグラフと表 (クリックでその期間に絞り込み)
- 再生: 期間内の移動経路を、移動していた時間に沿って地図上で伸ばして再生する。再生・一時停止、位置のシーク、速度 (×0.5〜×4)
  - 自動カメラ: 前後の移動の大きさに応じてズームを滑らかに変え、現在地を追う
  - 自宅付近をぼかす (既定はオフ): 自宅と判定された滞在ごとに半径 5km の範囲を作り、範囲内の経路と現在地を再生と書き出す動画に出さず、範囲を灰色の円で描く。範囲内を移動していた時間は再生に残し、その間は円を青くして縁を太い実線にする。範囲の中心は自宅から最大 2.5km の乱数でずらして読み込み時に決め、データと一緒に保存するので、何度書き出しても同じ範囲になる
  - 動画の書き出し: 地図タイルと経路を canvas に描き、MediaRecorder で MP4 (非対応のブラウザでは WebM) にする。タイルは CORS で読み込めたものだけを描く
- 出力 (AI 向けエクスポート)
  - 期間に重なる元データのレコード (`semanticSegments` / `rawSignals` / `timelineObjects` / iOS の配列) を、値を丸めずに元の構造のまま出力
  - 実データに含まれるキーの一覧から、除外するキーをチェックで選ぶ (既定では `rawSignals.wifiScan` を除外)
  - クリップボードへのコピーとダウンロード
- `/keys` に各形式の JSON のキーの意味をまとめた解説ページ

日付はブラウザのタイムゾーンで区切り、日付をまたぐ滞在・移動は開始日に計上します。

## 技術スタック

- [Vite+](https://viteplus.dev/) (Vite / Vitest / Oxlint / Oxfmt)
- React 19 / TypeScript
- [HeroUI](https://heroui.com/) v3 + Tailwind CSS v4、アイコンは [Phosphor Icons](https://phosphoricons.com/)
- [Leaflet](https://leafletjs.com/) + [React Leaflet](https://react-leaflet.js.org/)、地図は OpenStreetMap
- ホスティングは Netlify (静的サイト)

[newt239/vite-react-template](https://github.com/newt239/vite-react-template) をもとに、Void (Cloudflare Workers / D1 / KV) の部分を外して静的 SPA にしています。

## 開発

Node.js のバージョンは `package.json` の `devEngines.runtime` で固定しており、`pnpm run` 経由なら自動で取得されます。

```bash
pnpm install
pnpm run dev
```

画面の「サンプルデータで試す」で、架空の 3 週間分のデータを読み込めます。

## デプロイ (Netlify)

リポジトリを Netlify にインポートすると `netlify.toml` の設定でビルドされます (`pnpm run build` → `dist`)。

## ディレクトリ構成

| パス                | 内容                                                                           |
| ------------------- | ------------------------------------------------------------------------------ |
| `src/lib/timeline/` | 各形式の解析 (`parse.ts`)、集計 (`stats.ts`)、元データの出力 (`raw-export.ts`) |
| `src/lib/date.ts`   | 日付キー・期間・表示の整形                                                     |
| `src/lib/geo.ts`    | 座標の解析・距離計算                                                           |
| `src/components/`   | 画面のコンポーネント                                                           |

## コマンド

| コマンド                         | 内容                               |
| -------------------------------- | ---------------------------------- |
| `pnpm run dev`                   | 開発サーバーを起動                 |
| `pnpm run build`                 | プロダクションビルド               |
| `pnpm run preview`               | ビルド成果物のプレビュー           |
| `pnpm run typecheck`             | 型チェック                         |
| `pnpm run lint` / `lint:fix`     | Oxlint によるリント                |
| `pnpm run format` / `format:fix` | Oxfmt によるフォーマット           |
| `pnpm run test` / `test:watch`   | Vitest によるテスト                |
| `pnpm run knip`                  | 未使用の依存・エクスポート検出     |
| `pnpm run codecheck`             | 上記チェックの一括実行 (CI と同等) |
