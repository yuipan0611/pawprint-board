# D02 Orca 桌面探勘與 D08 同時編輯驗收紀錄

日期 2026-12-08。對應 [任務拆分](2026-12-08-cli-pawmcp-delivery-dag.md) 的 D02 與 D08。擁有者在本日核准把外掛以開發資料夾載入 Orca，並核准約 15 分鐘的前景操作。

**驗證層級**：本紀錄是**真正的 Orca 桌面操作**。外掛從分支 `claude/pawprint-cli-pawmcp` 的乾淨 clone（`/tmp/pawprint-ci`）以 `orca plugin dev load` 載入，不是擁有者的工作目錄。畫布操作用 `orca computer`（拖曳、點擊、打字、設定欄位值），外部寫入用同一台機器上的 `node cli/pawprint.ts` 行程。每個案例都用一份新的 `fixtures/example.worktree-board.json` 副本，放在 `/tmp/pawprint-d02/`。

**環境**：macOS 27.2.1、Orca 1.4.299（外掛 API `orca.document.session`）、Node 24.18.0。

## D02 探勘結果

| 狀態 | 做法 | 畫面 | 檔案 |
| --- | --- | --- | --- |
| 未修改 | 開啟 `case-a` 後，CLI `append note-1 agent-result-A` | 1.5 秒內畫面出現新文字，沒有未存標記 | 只有 CLI 寫入的內容；之後 Orca 沒有再寫檔 |
| 有本地修改 | 在 `case-c` 拖曳 `note-1` | 復原鍵亮起 | **約 1 秒內 Orca 就把移動寫進檔案**（mtime 在拖曳後一秒內更新），分頁沒有未存標記 |
| 外部寫入緊鄰 Orca 儲存 | 在 `case-a` 連續三輪：拖曳 `note-1` 的同時，延遲 0.2、0.4、0.6 秒執行 CLI 追加 `race-1..3` | 每輪畫面都同時有新位置與新文字 | 三輪後檔案座標是最後一次拖曳的位置，`race-1`、`race-2`、`race-3` 各出現一次 |

**結論**：Orca 1.4.299 對這個自訂編輯器的修改幾乎立即寫檔，「已輸入尚未存檔」的時間窗大約一秒。外部寫檔會透過 `merge(base, outside, mine)` 合併後呼叫 `onReplace`，畫面跟著更新。因此 D08 的主要風險不在存檔時序，而在**正在編輯的便貼**：草稿已經寫到磁碟，外部改寫同一段正文時 `mine` 等於 `base`，合併不會回報衝突。

## D08 案例

| 案例 | 操作 | 結果 |
| --- | --- | --- |
| 位置與正文交錯 | `case-c`：拖曳 `note-1`（已自動存檔），CLI 追加 `agent-result-C` | 畫面與檔案都保留新位置和追加，追加只出現一次 |
| 外部更新後復原 | 接上一步，按 **Undo** | 檔案 `note-1` 回到 `x 130, y -150`，`agent-result-C` 仍在且只出現一次；**Redo** 亮起 |
| 同一正文明確衝突（修正前） | `case-c`：編輯 `note-1` 打入 ` human-draft`（一秒內已寫檔），CLI 以讀到的 `textVersion` 執行 `set-text agent-version`，回應 `ok:true` | **問題**：沒有衝突提示，文字框仍是草稿；再打 ` more` 後檔案變成 `…agent-result-C human-draft more`，agent 已回報成功的 `agent-version` 被覆蓋 |
| 同一正文明確衝突（修正後，提交 `e880a50`） | `case-d`：同樣步驟，打字改用設定欄位值 | 編輯框關閉，出現 **This note was changed outside while you edited it**，兩欄分別是 `agent-version` 與草稿；檔案保持 `agent-version`。按 **Use my draft** 後檔案變成草稿，再按 **Undo** 回到 `agent-version` |
| 拖曳過程中外部寫入 | 見 D02 第三列 | 三輪都保留兩邊的修改 |

**修正**：`editor/app.ts` 在 `onReplace` 時比對正在編輯的便貼，正文和本地草稿不同就關閉編輯器並加入衝突，草稿留在面板裡。無頭瀏覽器檢查新增「草稿已存檔後被外部改寫」與「之後打字不會覆蓋外部文字」兩項，拿掉修正時第一項會逾時失敗。

## 最終檔案（重開時讀到的內容）

| 檔案 | sha256 前 16 碼 | `note-1` | 其他 |
| --- | --- | --- | --- |
| `case-a` | `03e853ff3080f343` | `x -74, y -303`，正文末尾 `agent-result-A`、`race-1`、`race-2`、`race-3` 各一行 | 3 個項目、2 條連線、釘選 `note-1` |
| `case-c` | `40f772fe02b2fcbd` | `x 130, y -150`，正文末尾 `agent-result-C human-draft more`（修正前的覆蓋結果） | 同上 |
| `case-d` | `e93685134db76872` | `x 130, y -150`，正文 `agent-version` | 同上 |

## 未解的觀察

- 第一次拖曳（`case-b`）把便貼拖到右側釘選欄上方放開，便貼移動了，但沒有存檔，復原鍵也沒亮。之後在畫布內的拖曳都正常。無頭 Chromium 用同樣路徑拖到釘選欄上方可以正常存檔與復原（已加成檢查），所以還不能確定是外掛問題還是 `orca computer` 拖曳在 Electron 裡的行為。之後由真人在 Orca 裡重試一次。
- 本輪的打字在前景用 `type-text`，修正後的驗證改用 `set-value`（背景操作），兩者都會觸發編輯器的 `input` 事件。

## 尚未涵蓋

- D09：裝好的外掛與 `contributes.mcpServers` 啟動的 PawMCP，見 [D09 驗收紀錄](2026-12-09-d09-installed-plugin-acceptance.md)。
