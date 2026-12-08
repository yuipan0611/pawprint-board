# D06 離線 CLI 驗收紀錄

日期 2026-12-08。對應 [任務拆分](2026-12-08-cli-pawmcp-delivery-dag.md) 的 D06 與 [Memo 操作合約](../specs/pawprint-memo-operations.md)。

**驗證層級**：本紀錄是 fixture＋真實 OS 行程的結果，不含 Orca 桌面。環境為 Linux、Node 22.23；每個指令都是獨立的 `node cli/pawprint.ts` 行程，操作暫存目錄裡的 `fixtures/example.worktree-board.json` 副本。`$BOARD` 代表那份副本的絕對路徑。

**使用條件**：該板沒有在 Orca 開啟，也沒有其他程式同時直接改檔。Orca 同時編輯屬於 D08。

**格式提醒**：第一次寫入會把檔案改成 `serializeBoard` 的標準縮排與欄位順序（和編輯器存檔相同），所以文字 diff 會看到排版變動；第 8 段用 id 比對內容差異。

**自動測試**：`node --test test/cli.test.ts` 13 項通過，涵蓋四個行程同時追加、過時版本衝突、五種拒寫格式、寫入中途被殺、鎖被佔用。

### 1. search：列出全部便貼
```sh
$ pawprint search --board $BOARD --query '' --json
{"ok":true,"op":"search","board":"$BOARD","changed":false,"result":{"memos":[{"id":"note-1","text":"Example data, not your worktrees.\nCheckout can't ship until the rate-limit fix lands.","textVersion":"c893fbd5d5c93004","color":"yellow","pinned":true,"x":130,"y":-150,"w":200,"h":140}]}}
# exit 0
```

### 2. append：Orca 未開啟時追加測試結果
```sh
$ pawprint append --board $BOARD --id note-1 --text 'API tests passed' --json
{"ok":true,"op":"append","board":"$BOARD","changed":true,"result":{"memo":{"id":"note-1","text":"Example data, not your worktrees.\nCheckout can't ship until the rate-limit fix lands.\nAPI tests passed","textVersion":"536169e6661b1fe9","color":"yellow","pinned":true,"x":130,"y":-150,"w":200,"h":140}}}
# exit 0
```

### 3. search：另一個行程讀回同一 id 與新正文
```sh
$ pawprint search --board $BOARD --query 'API tests passed' --json
{"ok":true,"op":"search","board":"$BOARD","changed":false,"result":{"memos":[{"id":"note-1","text":"Example data, not your worktrees.\nCheckout can't ship until the rate-limit fix lands.\nAPI tests passed","textVersion":"536169e6661b1fe9","color":"yellow","pinned":true,"x":130,"y":-150,"w":200,"h":140}]}}
# exit 0
```

### 4. set-text：用過時版本替換（預期衝突、檔案不變）
```sh
$ pawprint set-text --board $BOARD --id note-1 --text agent-version --expect-version 0000000000000000 --json
{"ok":false,"op":"set-text","board":"$BOARD","error":{"code":"conflict","message":"The memo text changed since it was read.","current":{"id":"note-1","text":"Example data, not your worktrees.\nCheckout can't ship until the rate-limit fix lands.\nAPI tests passed","textVersion":"536169e6661b1fe9","color":"yellow","pinned":true,"x":130,"y":-150,"w":200,"h":140}}}
# exit 4
```

檔案雜湊前後：`233300522ebf9563` → `233300522ebf9563`

### 5. set-text：用剛讀到的版本替換
```sh
$ pawprint set-text --board $BOARD --id note-1 --text 'Example data, not your worktrees.
API tests passed (rerun)' --expect-version 536169e6661b1fe9 --json
{"ok":true,"op":"set-text","board":"$BOARD","changed":true,"result":{"memo":{"id":"note-1","text":"Example data, not your worktrees.\nAPI tests passed (rerun)","textVersion":"b18a049fabdd0072","color":"yellow","pinned":true,"x":130,"y":-150,"w":200,"h":140}}}
# exit 0
```

### 6. add：新增並釘選
```sh
$ pawprint add --board $BOARD --text 'Deploy checklist' --color green --pin --json
{"ok":true,"op":"add","board":"$BOARD","changed":true,"result":{"memo":{"id":"note-h9s011ai14","text":"Deploy checklist","textVersion":"52ff220890cbd13b","color":"green","pinned":true,"x":400,"y":-150,"w":200,"h":140}}}
# exit 0
```

### 7. pin：解除 note-1 釘選，重送一次
```sh
$ pawprint pin --board $BOARD --id note-1 --off --json
{"ok":true,"op":"pin","board":"$BOARD","changed":true,"result":{"memo":{"id":"note-1","text":"Example data, not your worktrees.\nAPI tests passed (rerun)","textVersion":"b18a049fabdd0072","color":"yellow","pinned":false,"x":130,"y":-150,"w":200,"h":140}}}
# exit 0
```

```sh
$ pawprint pin --board $BOARD --id note-1 --off --json
{"ok":true,"op":"pin","board":"$BOARD","changed":false,"result":{"memo":{"id":"note-1","text":"Example data, not your worktrees.\nAPI tests passed (rerun)","textVersion":"b18a049fabdd0072","color":"yellow","pinned":false,"x":130,"y":-150,"w":200,"h":140}}}
# exit 0
```

### 8. 落盤前後的內容差異（依 id 比對，忽略 JSON 縮排與欄位順序）
```
改變 note-1.text: "Example data, not your worktrees.\nCheckout can't ship until the rate-limit fix lands." → "Example data, not your worktrees.\nAPI tests passed (rerun)"
新增 note-h9s011ai14: {"id":"note-h9s011ai14","kind":"note","x":400,"y":-150,"w":200,"h":140,"text":"Deploy checklist","color":"green"}
連線：不變
釘選：["note-1"] → ["note-h9s011ai14"]
標題、背景：不變
```
