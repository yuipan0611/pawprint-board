# Pawprint Board

- 專案以 Orca 桌面外掛與目前的 TypeScript 入口為開發基礎。外掛說明與實際能力一起更新。
- 源碼與驗收以本 repo 為準。範例資料用可公開的 fixture。工作區讀取、畫布資料與 Git 歷史之間使用清楚的接頭。
- 功能規格放 `docs/specs/`，設計稿放 `docs/design/pawprint-board/`，討論與決策放 `docs/discussions/`。以繁中撰寫專案文件，檔名使用小寫英文與連字號。
- 每個新增或修改的 UI 元件都遵循[四語元件與操作提示規格](docs/specs/component-localization.md)。元件透過共用語系資源取得英文、繁體中文、简体中文、日本語文案。操作元件提供短名稱與白話提示，滑鼠停留和鍵盤聚焦顯示同一份說明。
- 結果要區分 manifest／靜態檢查、fixture、自動測試與真正的 Orca 桌面操作。發布更新以此次人類授權的分支、tag 和市集範圍為準。
- 提交社群市集或更新版本時，依[市集發布規則](docs/specs/orca-marketplace.md)核對版本標籤、來源與回報連結，並查驗市集的實際收錄狀態。
