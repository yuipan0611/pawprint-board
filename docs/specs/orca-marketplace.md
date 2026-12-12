# Orca 社群外掛市集發布規則

Pawprint Board 從 `0.2.0` 起將卡片盒列為每個市集版本的基本功能。社群市集會從 GitHub 自動發現外掛，檢查通過後才會收錄。使用者可在市集找到原始碼，透過 GitHub Issues 回報錯誤或提出建議。[市集狀態](https://orca.dev/plugins/yuipan0611/pawprint-board) · [專案原始碼](https://github.com/yuipan0611/pawprint-board) · [Issues](https://github.com/yuipan0611/pawprint-board/issues)

## 每版必驗的卡片盒

使用[卡片盒範例](../../fixtures/card-boxes.worktree-board.json)與[白板互動測試](../../tools/preview/README.md)確認一般白板就能框選工作卡和便利貼、將便利貼拖進或拖出框，以及拖動標題帶走整組。解散後卡片保留在原位，存檔重開後保留框、成員與連線。這些操作通過驗收後才建立市集標籤。所有使用者安裝同一個含卡片盒的版本。[卡片分組規格](pawprint-board.md#卡片分組)

## 首次提交

- 使用公開、未封存且非 fork 的 GitHub repo，加入 `orca-plugin` topic。在根目錄放置格式 2 的 `orca-plugin.json`。發布者身分來自 repo 擁有者；若 manifest 填寫 `publisher`，值須與擁有者一致。本專案的發布者為 `yuipan0611`。外掛 ID 和發布者名稱須避開官方或保留名稱。[官方投稿指南](https://orca.dev/plugins/add)
- 提供 manifest 的 `license` 或 GitHub 可辨識的授權檔。外掛須免費安裝與使用，禁止付費解鎖、冒用品牌、惡意程式、刻意混淆程式碼、追蹤使用者及露骨內容。本專案採 MIT 授權。[專案授權](../../LICENSE) · [官方收錄政策](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-listing-policy.md)
- 檢查發布版本內的檔案。Orca 接受圖片（含 GIF）及 WOFF／WOFF2 字型，會排除含執行檔、原生模組、壓縮封裝、符號連結或 TTF／OTF 字型的版本。[官方檔案規則](https://orca.dev/plugins/add)

## 發布與後續更新

1. 平常可繼續將修改合併至 `main`。準備發布時，更新 manifest 的 `version`，確認 `repository` 指向本專案、`homepage` 指向 Issues，並保留 README 的回報入口。
2. 從 Orca 原始碼目錄執行 `pnpm validate:plugin /path/to/pawprint-board`，檢查準備發布的提交。在 Pawprint Board 目錄可另跑 `orca plugin check .` 和 `orca plugin test .` 驗證本專案。[官方驗證方式](https://orca.dev/plugins/add)
3. 驗證通過後，為該提交建立與 manifest 版號相符的新 `vX.Y.Z` 標籤，推送到 GitHub。單獨推送 `main` 不會觸發市集換版。每個已收錄版本都鎖定提交與內容雜湊，移動舊標籤會被拒絕。[官方更新規則](https://github.com/stablyai/orca-community-plugins#public-record)
4. 查看市集狀態頁，核對版本與結果。一般通過檢查的版本通常在一小時內出現；出現 `under-review` 時，依頁面列出的原因處理。社群目錄由 Orca 產生，投稿方式是 topic 加版本標籤。[官方投稿流程](https://orca.dev/plugins/add) · [Pawprint Board 市集狀態](https://orca.dev/plugins/yuipan0611/pawprint-board)

## 首版的大小覆核紀錄

2026-12-13（台北時間），Orca 已掃描 `v0.1.0`（提交 `6a4b704`）。該次紀錄為 `rejected`，原因為 `under-review: size`，當時尚未收錄。本機驗證器、93 項外掛測試與 76 項瀏覽器互動檢查均已通過。[首版標籤](https://github.com/yuipan0611/pawprint-board/tree/v0.1.0) · [該次官方掃描紀錄](https://raw.githubusercontent.com/stablyai/orca-community-plugins/2f7dda82617f24762cf24a3ab03de0cfde64daf1/status.json)

首版 Git 追蹤檔案合計約 9.2 MB，其中約 8.8 MB 在 `docs/`。這兩個數字是首版實測值；官方狀態只標示 `size`，未列出容量門檻或特定檔案。後續官方目錄已將該版本列為 `listed`。[首版收錄紀錄](https://github.com/stablyai/orca-community-plugins/blob/ee8098609705dc9ec6774a81525b1e70102b453a/status.json) · [目前市集狀態](https://orca.dev/plugins/yuipan0611/pawprint-board)
