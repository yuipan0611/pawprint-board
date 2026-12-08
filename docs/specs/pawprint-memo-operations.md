# Memo 操作合約（CLI 與 PawMCP）

更新日期 2026-12-08。對應 [任務拆分](../discussions/2026-12-08-cli-pawmcp-delivery-dag.md) 的 D01。CLI 與本機 stdio PawMCP 用同一份合約、同一套程式操作 `.worktree-board.json` 裡的便貼（memo）。

## 範圍

- 只動 `kind: "note"` 的便貼。worktree 卡、連線、背景、標題原樣保留。
- 每次操作都要明確指定一張白板。CLI 用 `--board <path>`；PawMCP 的 `board` 參數必須落在啟動時設定的允許清單內，工具輸入不能擴大清單。
- 第一版的使用條件：該板沒有在 Orca 開啟，也沒有其他程式同時直接改檔。Orca 同時編輯的協調在 D08 驗收。

## 五種操作

| 操作 | CLI | PawMCP 工具 | 輸入 | 成功回應 `result` |
| --- | --- | --- | --- | --- |
| 搜尋 | `pawprint search` | `memo_search` | `query`（不分大小寫的子字串；空字串列出全部） | `{ memos: Memo[] }` |
| 新增 | `pawprint add` | `memo_add` | `text`，可選 `color`、`pin`、`x`／`y`（中心點） | `{ memo: Memo }` |
| 追加 | `pawprint append` | `memo_append` | `id`、`text`（一行或多行） | `{ memo: Memo }` |
| 替換正文 | `pawprint set-text` | `memo_set_text` | `id`、`text`、`expectVersion` | `{ memo: Memo }` |
| 釘選 | `pawprint pin` | `memo_pin` | `id`、`pinned`（明確的 `true`／`false`） | `{ memo: Memo }` |

`Memo` 的欄位：

```json
{ "id": "note-k3f9q2xa7m", "text": "API tests passed", "textVersion": "5f1c0a7e93b24d11",
  "color": "yellow", "pinned": false, "x": 120, "y": -40, "w": 200, "h": 140 }
```

- **`textVersion`** 是正文 UTF-8 的 SHA-256 前 16 個十六進位字。替換正文時必須帶上讀取時拿到的版本。
- **追加** 在現有正文後換行加上新文字；正文是空的就直接寫入。同一請求重送會再追加一次，呼叫端不該自動重試成功過的追加。
- **釘選** 接收明確的開或關。重送同一請求維持同一狀態，檔案不變時不寫檔。
- **新增** 的 id 是 `note-` 加 10 碼小寫英數亂數。舊的 `note-1` 這類 id 原樣保留。沒給座標時放在現有物件的右側，不和既有物件重疊。

## 回應與退出碼

CLI 加 `--json` 時，stdout 只輸出一個 JSON 物件；PawMCP 把同一個物件放在 `structuredContent`，並在 `content[0].text` 放同一份 JSON 文字。失敗時 PawMCP 回 `isError: true`。

```json
{ "ok": true, "op": "append", "board": "/abs/path/plan.worktree-board.json", "changed": true, "result": { "memo": { } } }
{ "ok": false, "op": "set-text", "error": { "code": "conflict", "message": "…", "current": { } } }
```

| `error.code` | CLI 退出碼 | 意思 | 檔案 |
| --- | --- | --- | --- |
| — | 0 | 成功 | 有改才寫（`changed`） |
| `usage` | 2 | 參數缺少或格式錯 | 不動 |
| `not_found` | 3 | 板子不存在，或 id 不是便貼 | 不動 |
| `conflict` | 4 | `expectVersion` 和目前正文不符；`current` 附目前的 Memo | 不動 |
| `refused` | 5 | 拒寫：不是合法 JSON、`format` 不是 `pawprint-board`、`version` 比這版新，或檔案含這版無法保真寫回的內容（未知欄位、懸空的連線或釘選） | 不動 |
| `not_allowed` | 6 | PawMCP：板子不在允許清單（含經 symlink 指向清單外的檔案） | 不動 |
| `busy` | 7 | 等不到寫入鎖，或讀到寫之間檔案連續被別的程式改動 | 不動 |

## 寫入規則

1. 板子路徑先換成實際路徑（解開 symlink 與 `..`），同一張板的所有別名都用同一把鎖、換同一個檔，symlink 本身保持不動。
2. 對同一張板的 CLI／PawMCP 寫入以同目錄的 `<board>.lock` 序列化（`O_EXCL` 建立，內含 pid 與時間）。持有者行程已不存在，或鎖超過 30 秒，就視為殘留鎖。清除殘留鎖時先以 `O_EXCL` 取得 `<board>.lock.break`，在它之下再確認一次仍是殘留鎖才刪除，避免兩個等待者都以為自己清掉的是舊鎖、結果刪掉對方剛拿到的新鎖。清除者中途結束留下的 `.lock.break` 超過 30 秒後由下一個寫入者移除。
3. 取得鎖後讀檔、驗證、套用操作。寫檔先寫同目錄暫存檔、`fsync`，換檔前再比一次原檔雜湊；被別的程式改過就重讀重做，最多三次，仍不一致回 `busy`。
4. 用 `rename` 原子換檔。中途中斷時，磁碟上不是完整舊檔就是完整新檔；殘留的暫存檔不影響下一次寫入。
5. 唯讀的搜尋不取鎖，但同樣做格式驗證。

## 案例表

| # | 情境 | 預期 |
| --- | --- | --- |
| 1 | 在範例板對 `note-1` 追加 `API tests passed` | 退出碼 0；正文多一行；其他卡、連線、釘選不變 |
| 2 | 另一個行程搜尋 `API tests passed` | 退出碼 0；回傳 `note-1` |
| 3 | 兩個行程同時對 `note-1` 各追加一行 | 兩行都在，各出現一次 |
| 4 | 用舊的 `expectVersion` 替換正文 | 退出碼 4、`conflict`；檔案雜湊不變 |
| 5 | 壞 JSON／`version: 2`／含未知欄位的板 | 退出碼 5、`refused`；檔案雜湊不變 |
| 6 | 對 `note-1` 送兩次 `pinned: true` | 兩次都成功；第二次 `changed: false` |
| 7 | 對 worktree 卡或不存在的 id 追加 | 退出碼 3 |
| 8 | 寫入中途行程被殺 | 檔案仍可解析；下一次寫入成功 |
| 9 | PawMCP 收到允許清單外的板，或指向清單外的 symlink | `not_allowed`；檔案雜湊不變 |
| 10 | 同一操作分別經 CLI 與 PawMCP | 回應的 `result` 結構相同 |
