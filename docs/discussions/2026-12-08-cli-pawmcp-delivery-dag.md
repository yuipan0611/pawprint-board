# Pawprint CLI 與 PawMCP 任務拆分

更新日期 2026-12-08。Claude Opus 5.5 提出初稿，Codex 對照目前的程式與測試，拆開了離線 CLI 驗收、Orca 同時編輯以及 PawMCP 啟用三個交付條件。下方 D01–D09 是規劃中的任務。

第一個可用情境是 **Orca 未開啟該板時，agent 用 CLI 將測試結果追加到既有交接 memo**。CLI 與本機 stdio PawMCP 操作同一份 `.worktree-board.json`，共用 memo 操作與檔案寫入程式。第一版提供搜尋、新增、追加、替換正文與釘選。[原本的檔案保存決策](2026-12-08-storage-and-sharing.md)

## 任務依賴

箭頭從前置任務指向後續任務。任務表列同一份直接依賴，可按 ID 交派。

```mermaid
flowchart TD
    D01[操作合約]
    D02[Orca 桌面探勘]
    D03[Memo 資料模型]
    D04[編輯器合併與復原]
    D05[CLI 與本機寫入]
    D06[離線 CLI 驗收]
    D07[PawMCP stdio]
    D08[Orca 同時編輯驗收]
    D09[Orca 安裝後驗收]
    D01 --> D02
    D01 --> D03
    D03 --> D04
    D03 --> D05
    D05 --> D06
    D05 --> D07
    D02 --> D08
    D04 --> D08
    D05 --> D08
    D06 --> D09
    D07 --> D09
    D08 --> D09
```

| 任務 | 直接前置 | 負責角色與交付範圍 | 驗收證據 |
| --- | --- | --- | --- |
| D01 | — | 規劃。確認五種 memo 操作、輸入與 JSON 回應、已指定白板的範圍、衝突和拒寫語意。實作時把合約寫入 `docs/specs/`。 | 用同一份案例表定義 CLI 與 PawMCP 的輸入、回應及檔案差異。替換正文須提供讀取時取得的正文版本。釘選接收明確的開或關，重送同一請求維持同一狀態。 |
| D02 | D01 | QA。經擁有者核准載入外掛後，用 fixture 副本探查目前 Orca 的緩衝區、檔案變更通知及儲存時序。只交探勘紀錄。 | 分別在未修改、已輸入尚未存檔、外部換檔緊鄰 Orca 儲存三種狀態測試。記錄 Orca 版本、是否更新畫面、何時觸發合併、存檔與重開後的 JSON。用結果決定 D08 的接法。 |
| D03 | D01 | 模型工程。調整 `editor/model.ts` 與模型測試。新 memo 用碰撞機率足夠低的 ID，舊 ID 原樣保留。合併分開處理位置、正文與每筆釘選，回傳同欄衝突所需的兩份內容。 | `orca plugin test .` 新增回歸案例。移動＋改正文兩邊保留，同時新增保留兩張，同時釘選不同 memo 保留兩筆，同一正文衝突時兩份內容都可取得。舊 ID、連線、釘選與 v1 fixture 能繼續使用。 |
| D04 | D03 | 編輯器工程。調整 `editor/app.ts`、`editor/sync.ts` 與編輯器測試，顯示正文衝突並保留可復原的草稿。復原／重做只改回本次本地操作涉及的欄位。 | `orca plugin test .` 用 mock host 驗證外部更新與正文衝突。無頭瀏覽器驗證提示、保留兩份文字，以及外部更新後按復原仍保留 agent 已寫入的內容。 |
| D05 | D03 | CLI 工程。新增本機 CLI 與共用檔案寫入層。明確指定白板，嚴格驗證格式，序列化同一板的 CLI／PawMCP 寫入，並以同目錄暫存檔原子換檔。 | 提議 `node --test test/cli.test.mjs`。各開一個真實 OS 行程對同一 memo 追加，兩邊的內容各出現一次。過時正文替換、壞 JSON、較新版本和其他無法保真更新的格式拒寫，原檔雜湊不變。替換中斷後仍是完整舊檔或完整新檔，下一次寫入可以執行。 |
| D06 | D05 | CLI QA。用暫存 fixture 跑完五種操作，交命令、退出碼與前後 JSON。 | Orca 未開啟該板時，追加一行測試結果，獨立行程讀回同一 ID 和新正文，其他卡、連線和釘選保持原值。這是第一個可獨立簽收的 CLI 交付。 |
| D07 | D05 | MCP 工程。新增 PawMCP stdio，沿用 D05 寫入層。PawMCP 啟動時讀取由使用者設定的允許清單，工具輸入無法擴大清單。 | 提議 `node --test test/pawmcp.test.mjs`。啟動真實 stdio 行程跑 `initialize`、`tools/list`、`tools/call`。同一操作透過 CLI 與 MCP 得到等價結果，分別生成的 ID 可各自回查。兩入口對同一 memo 同時追加時兩筆都在。同一 workspace 裡另一張板、透過 symlink 指向未核准的板都拒寫，檔案雜湊不變。 |
| D08 | D02、D04、D05 | 桌面整合。依 D02 實測結果選擇 Orca 與外部寫入如何協調，交程式或可核對的寫入順序，以及真機驗收紀錄。 | 在 Orca 真機測試位置與正文交錯更新、同一正文明確衝突、外部更新後復原，以及外部寫入正好發生於 Orca 儲存前後。每組記錄兩個操作、退出結果、存檔與重開後的 JSON。已回報成功的內容都必須保留，或有可取回的衝突版本。若無法建立可靠的協調方式，維持 D06 的離線使用範圍。 |
| D09 | D06、D07、D08 | 整合 QA。從裝好的外掛與已安裝的 PawMCP 啟動命令驗收。`orca-plugin.json` 的 `contributes.mcpServers` 和最低版本放在這一批。 | 先跑 `orca plugin validate .`、`orca plugin check .`。經核准後，在不依賴原始碼工作目錄的 Orca 會話確認找得到命令、agent 看得到工具、追加後畫布更新。未允許的板拒寫，關閉重開後結果仍在。保留 manifest 結果、工具回應和白板前後檔案。 |

## 並行工作與合併順序

1. D01 定好合約後，D02 探查 Orca 與 D03 改模型可平行。D02 的核准若還在等，D03 照常進行。
2. D03 合併後，D04 負責編輯器，D05 負責 CLI 與檔案寫入，可用不同 worktree 開工。D05 不需在 D04 的 worktree 裡實作。
3. D05 合併後，D06 可獨立簽收離線 CLI，D07 可平行接 PawMCP。D08 等 D02、D04、D05 就緒後可平行進行。D06、D07、D08 全數通過後才進 D09。

## 兩個寫入邊界

- **檔案鎖的涵蓋範圍。** D05 的鎖與原子換檔可用來驗證參與這個流程的 CLI／PawMCP 行程。Orca 有自己的存檔路徑，寫入前重新比對檔案雜湊與換檔之間仍可能插入另一筆寫入。D08 要同時有可說明這段時序的協調機制與可重現的真機證據。D06 的使用條件是該板未在 Orca 開啟，且沒有其他程式在同時直接改檔。官方文件已描述 `merge(base, outside, mine)` 的 `base` 行為，D02 用目前 app 版本核對實際存檔時序。[Orca 自訂編輯器文件](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md#custom-editors)
- **PawMCP 寫入範圍。** Orca 的 agent／workspace 設定決定工具出現在哪些會話。PawMCP 在處理請求時再依使用者指定的白板清單驗證實際路徑。清單存放與安裝啟動方式留在 D01／D09 確認，使用者設定一次後可重複操作該板。[Orca MCP 設定](https://api.onorca.dev/docs/agents/mcp-servers#choose-agents-and-workspaces)

## 離線 CLI 驗收範例

以下是 **D06 提議的介面**，待 D05 實作後執行。只複製並修改範例板。第二個 CLI 行程搜尋同一張 memo，驗收者對照 JSON 裡的 `note-1`、`edge-2` 與 `pins`。

```sh
fixture_dir=$(mktemp -d)
board="$fixture_dir/example.worktree-board.json"
cp fixtures/example.worktree-board.json "$board"
pawprint append --board "$board" --id note-1 --text 'API tests passed' --json
pawprint search --board "$board" --query 'API tests passed' --json
```

預期兩次命令退出碼皆為 `0`，第二次回傳 `note-1`，並且 `API tests passed` 只新增一行。嘗試用過時的正文版本執行 `set-text` 時，預期為非零退出碼、JSON 衝突回應，且落盤檔案雜湊不變。

## 真機共同寫入驗收範例

D08 每次使用一份新的範例板副本，記錄 Orca 版本、儲存設定、操作順序、CLI 回應和重開後的 JSON。若 D02 找到可能互相覆蓋的時序，使用可暫停其中一方寫入的測試方式固定該順序，再重跑以下案例。

| 操作 | 重開後或衝突時應看見的結果 |
| --- | --- |
| Orca 移動 `note-1`，在存檔前後分別以 CLI 追加 `agent-result` | 座標與追加都保留，追加只出現一次。 |
| Orca 保留未存的 `human-draft`，CLI 先替換成 `agent-version`，再嘗試儲存 | 有明確衝突提示，兩份正文可查閱並可恢復。 |
| Orca 移動 `note-1`，CLI 追加 `agent-result`，在 Orca 按復原再存檔 | 位置回到移動前，`agent-result` 仍在。 |

## 本輪查核

來源版本 `7654628`，本機 Orca CLI `1.4.295`。

- **Manifest／靜態檢查** `orca plugin validate . --json` 與 `orca plugin check . --json` 通過。將 `contributes.mcpServers` 加到暫存外掛副本後，`engines.orca >=1.4.248` 被拒，改成 `>=1.4.276` 通過。這次驗證的是 manifest 欄位與版本門檻。[Orca manifest 規格](https://github.com/stablyai/orca/blob/main/skill-guides/orca-plugin-authoring/references/manifest.md#mcpservercontribution)
- **現有自動測試** `orca plugin test .` 通過 26 項。現有 `mockEditorHost` 測試有驗不同物件間的外部更新。
- **Fixture 重現** 直接執行現有 `editor/model.ts`，確認三個反例。人移動同一張 memo 時吞掉 agent 的正文更新。兩方同時新增會取得同一 ID，只留下其中一張。兩方同時釘選不同 memo，只保留一筆。
- **真實 Orca 桌面** 外掛載入、存檔競態、PawMCP 發現與啟動列為待驗。產品功能本輪仍在規劃階段。
