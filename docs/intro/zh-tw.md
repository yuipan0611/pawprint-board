<h1 align="center">Pawprint Board</h1>

<p align="center">
  <a href="../../README.md"><kbd>English</kbd></a> ·
  <kbd>繁體中文 ✓</kbd> ·
  <a href="zh-cn.md"><kbd>简体中文</kbd></a> ·
  <a href="ja.md"><kbd>日本語</kbd></a>
</p>

Pawprint Board 是 **Orca Desktop 的社群外掛**。當一個功能得等另一個 Git 工作樹的修改才能上線，你可以把兩個工作樹放上白板，從阻擋進度的卡片拉一條箭頭指向等候中的卡片，再釘上一張便條寫下原因。整張白板存在本機的 `.worktree-board.json` 檔，可以和團隊分享。

[Orca 市集狀態](https://orca.dev/plugins/yuipan0611/pawprint-board) · [GitHub 原始碼](https://github.com/yuipan0611/pawprint-board) · [完整英文指南](../../README.md#using-the-board)

上方的「新增便利貼」用來寫一張便條。「框選成卡片盒」可以拖出一個框，把多張卡片分組。拖動標題可以搬移整組，將便利貼的中心拖過框線即可加入或移出。

## 操作示範

結帳頁改版得等 API 的流量限制修好才能上線。拖動修正用的工作樹卡片時，紅色 **blocks** 箭頭會跟著移動。接著打開 **Git** 面板，點選「Add rate-limit budget」這筆提交，就能看到它改了哪兩個檔案。

![拖動 API 修正卡片時依賴線跟著移動，接著在 Git 面板打開提交並查看變更檔案。](../screenshots/worktree-demo.gif)

動畫使用範例資料，在 Chromium 中執行外掛編輯器並模擬 Orca 主程式。也可以看 [Orca 桌面實際截圖](../screenshots/orca-example-board.png)。

## 在 Orca 試用

需要 Orca Desktop 1.4.276 或更新版本。在終端機安裝開發預覽版，再到 Orca 分頁列按 **+**，選 **Pawprint Board (example)** 開啟範例白板。

```sh
orca plugin install yuipan0611/pawprint-board@main
```

Git 面板可選擇分支、定位目前提交、擷取、拉取、推送及重新整理。拉取只允許快轉，只有 Git 的推送目的地和畫面上顯示的追蹤分支相同時才會推送。滑鼠移到按鈕上，或用 Tab 聚焦，即可閱讀操作說明。

提交列右側以準星標示目前簽出位置、分支圖示標示其他本機分支、雲朵標示遠端追蹤分支。滑鼠停留或用 Tab 聚焦標記，可查看完整名稱。

你可以透過 GitHub Issues 聯繫維護者 [@yuipan0611](https://github.com/yuipan0611)。[回報問題](https://github.com/yuipan0611/pawprint-board/issues/new?template=bug-report.yml) · [提問或給建議](https://github.com/yuipan0611/pawprint-board/issues/new?template=feedback.yml)
