# AGENTS.md

## コミットメッセージ

- 1行以内で簡潔に記述する(本文・フッターは付けない)
- Conventional Commits形式(`feat:`, `fix:`, `chore:` など)に従う

## 方針

- コードにコメントを書かない (説明用のコメントやコメントアウトしたコードを残さない)。意図は命名・型・テスト・コミットメッセージで表す
- タイムラインのデータは外部に送信しない。`fetch` などで他オリジンへ通信する処理を追加しない (本番は CSP の `connect-src 'self'` で禁止している)
- タイムラインの各形式の差異は `src/lib/timeline/parse.ts` で吸収し、それ以降は `TimelineEntry` だけを扱う
- エクスポートの既定値はプライバシー寄りにする (座標なし・自宅職場を伏せる)
- `vite-plus` を更新するときは `pnpm-workspace.yaml` の catalog の `vite` (`@voidzero-dev/vite-plus-core`) も対応する版にそろえる。ずれると `vp build` が失敗する
