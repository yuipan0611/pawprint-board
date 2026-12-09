# D09 裝好的外掛與 PawMCP 驗收紀錄

日期 2026-12-09。對應 [任務拆分](2026-12-08-cli-pawmcp-delivery-dag.md) 的 D09。前置的 D06、D07、D08 已在 PR #1 合併，貓掌 Git 歷史在 PR #2 合併，`main` 為 `77dddd6`。

**結果：部分通過。** 裝好的外掛帶著 `contributes.mcpServers`，Orca 列得出 PawMCP，從外掛安裝位置啟動的 PawMCP 能讀寫允許的白板、拒寫其他白板，Orca 裡裝好的編輯器也讀得到寫入結果。**但 Orca 交給 agent 的啟動命令找不到 PawMCP**，所以「agent 看得到工具」這一項沒有通過。

**環境**：macOS、Orca 1.4.299、Node 24.18.0。

## 驗證層級

| 層級 | 本紀錄涵蓋的內容 |
| --- | --- |
| manifest／靜態檢查 | `orca plugin validate .`、`orca plugin check .`（乾淨 clone `/tmp/pawprint-ci`，`main` `77dddd6`） |
| 自動測試 | `orca plugin test .` 80/80（含 CLI 與 PawMCP 的 21 項）。這一層不涉及安裝 |
| 安裝後的檔案 | Orca 安裝目錄裡的 `cli/pawmcp.ts`，由真實的 stdio 行程啟動 |
| 真正的 Orca 桌面 | `orca plugin update`、`orca mcp list`、Orca 啟動的 Codex agent、裝好的編輯器開啟白板 |

## 安裝與登錄

1. `orca plugin update yuipan0611.pawprint-board` 從 `main` 更新。新版多了 MCP 伺服器，Orca 要求重新同意，以 `--approve <fingerprint>` 核准後狀態為 `idle`、`needsReconsent: false`。
2. 安裝目錄是 `~/Library/Application Support/orca/plugins/yuipan0611.pawprint-board/<內容雜湊>/`，同層的 `current` 指向目前版本。舊版（`7654628`，沒有 `cli/`）的資料夾仍留著。**每次更新，路徑中的雜湊都會改變。**
3. `orca mcp list --json` 列出：

   ```json
   { "name": "pawprint", "transport": "command", "agentsOff": [],
     "enabledForNewWorkspaces": true, "pluginKey": "yuipan0611.pawprint-board" }
   ```

4. 允許清單放在預設位置 `~/.config/pawprint/pawmcp.json`，只列一張測試白板：

   ```json
   {"boards": ["/tmp/pawprint-d09/d09.worktree-board.json"]}
   ```

   `/tmp/pawprint-d09/` 放兩份 `fixtures/example.worktree-board.json` 副本：`d09`（允許）和 `other`（不允許）。

## 從安裝位置啟動 PawMCP

以安裝目錄為工作目錄執行 `node cli/pawmcp.ts`，用一支 stdio 客戶端跑 `initialize`、`tools/list`、`tools/call`。

| 呼叫 | 回應 |
| --- | --- |
| `initialize` | `serverInfo` `{"name":"pawmcp","title":"Pawprint Board memos","version":"0.1.0"}` |
| `tools/list` | `boards_list, memo_search, memo_add, memo_append, memo_set_text, memo_pin` |
| `boards_list` | `ok:true`，`boards` 只有 `/tmp/pawprint-d09/d09.worktree-board.json` |
| `memo_append` `d09`／`note-1` `D09: appended through the installed PawMCP` | `ok:true` |
| `memo_search` `d09`／`D09` | 找到 `note-1`，正文最後一行是上面的追加 |
| `memo_append` `other`／`note-1` | `ok:false`，`error.code` `not_allowed`：「This board is not in the PawMCP allow list. Ask the person who set up PawMCP to add it.」 |

最終檔案（sha256）：

| 檔案 | sha256 | 內容 |
| --- | --- | --- |
| `d09.worktree-board.json` | `30e9ad060460e123467ec7d2c9b8d475fc945343e1e2c457b2cd712eda515079` | `note-1` 多一行追加，其餘項目、連線與釘選不變 |
| `other.worktree-board.json` | `b9e711b14d50a8e3cca9a431295e0b65af41fcb7fe72717af03e608ea065c156` | 拒寫前後雜湊相同 |

`orca plugin shot yuipan0611.pawprint-board --editor /tmp/pawprint-d09/d09.worktree-board.json` 用**裝好的外掛**在 Orca 的編輯器框架裡重新開啟這張白板，便貼顯示追加的那一行，右側釘選欄仍有 `note-1`。

Node 在 stderr 印出 `MODULE_TYPELESS_PACKAGE_JSON` 警告：外掛沒有 `package.json`，Node 往上找到使用者家目錄的 `package.json`。不影響 stdio 回應，可以在外掛根目錄加一份 `{"type":"module"}` 消掉。

## Orca 啟動的 agent

在 Orca workspace `/private/tmp/pawprint-d02` 用 `orca agent launch --agent codex` 各開一次終端機與聊天介面。

| 介面 | Orca 實際交給 agent 的設定 | 結果 |
| --- | --- | --- |
| 終端機（`--surface terminal`） | 命令列加上 `-c mcp_servers.pawprint.command='node' -c mcp_servers.pawprint.args=['cli/pawmcp.ts']`，**沒有工作目錄** | Codex 從 workspace 目錄啟動 `node cli/pawmcp.ts`，Node 回報找不到模組，agent 的工具清單裡沒有 pawprint |
| 聊天（`--surface chat`） | 沒有 pawprint 伺服器 | agent 看不到 pawprint 工具 |

終端機的啟動失敗是因為 manifest 指定相對路徑，但 Orca 1.4.299 沒有把外掛根目錄當成工作目錄，也沒有把路徑展開成絕對路徑。聊天介面的觀察只確認沒有收到 PawMCP 設定，沒有驗證原因相同。Orca 的外掛撰寫說明仍把 MCP 伺服器列為「保留、尚不可建置」。

對照 Orca 原始碼（`stablyai/orca` main，`e4c96891`，2026-12-09 讀取）：

- `src/shared/plugins/contributions/plugin-mcp-server-contribution.ts` 的 `pluginMcpServerTool` 把外掛的伺服器原樣轉成 `{ name, command, args, env }`。manifest 沒有 `cwd` 欄位，也沒有代表外掛根目錄的替換字。所以這是 Orca 目前的設計限制，不是 manifest 寫錯。
- 終端機 agent 的 `-c mcp_servers.*` 由 `src/main/mcp-servers/terminal/terminal-mcp-launch.ts` 在組裝啟動選項時加上。它跑在 `agent.launch.before` 掛鉤**之後**，所以掛鉤看不到 Orca 加的參數。
- 同一檔案在使用者的命令列或 agent 自己的設定已有同名伺服器時，會跳過 Orca 自己那份（日誌：「this terminal uses those instead of Orca's」）。

## 結論與待決

| D09 驗收項目 | 結果 |
| --- | --- |
| `orca plugin validate .`、`orca plugin check .` | 通過 |
| 不依賴原始碼工作目錄的 Orca 會話找得到命令 | Orca 列得出伺服器，但交給 agent 的命令解析不到檔案：**未通過** |
| agent 看得到工具 | **未通過**（終端機與聊天都看不到） |
| 白板保持開啟時，追加後畫布即時更新 | 尚未驗證（此次在寫入後才開啟編輯器檢查） |
| 未允許的板拒寫 | 通過，雜湊不變 |
| 寫入後重新開啟白板，結果仍在 | 通過（從安裝位置啟動的 PawMCP 寫入，裝好的編輯器讀得到） |

讓 agent 用到 PawMCP 的做法，待擁有者選擇：

- **外掛加 `agent.launch.before` 掛鉤**：Orca 啟動本機終端機 Codex 前，由 worker 在命令列加上完整的 `-c mcp_servers.pawprint.command`／`args`（外掛根目錄的絕對路徑）。Orca 看到同名伺服器就不會再加相對路徑那份。路徑跟著每次更新，但聊天介面拿不到，更新時要重新同意。必須略過 WSL、SSH 與 `runtime:` 啟動。只加 `cwd` 不可行：Orca 會因同名而跳過自己那份，留下沒有 `command` 的設定。
- **寫進 agent 自己的設定**：例如 Codex 的 `mcp_servers`。聊天與終端機都能用，Orca 會讓位給 agent 自己的同名伺服器。外掛安裝目錄的雜湊每次更新都會變。可以改指向原始碼 clone，或用 Orca 安裝目錄裡的 `current` 檔找出目前版本，但後者依賴 Orca 未公開的目錄結構。
- **維持部分通過**：等 Orca 正式支援外掛的 MCP 伺服器。

## 觀察

- 長的便貼正文會被裁切，追加的最後一行只露出上半（便貼不會自動長高）。這是既有行為，不是 D09 引入的。
- 測試在擁有者的 Mac 上留下 `~/.config/pawprint/pawmcp.json`、`/tmp/pawprint-d09/`，以及 `/private/tmp/pawprint-d02` workspace 裡的兩個 agent 會話，待擁有者決定是否清掉。
