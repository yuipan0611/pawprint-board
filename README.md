# Pawprint Board

A local-first worktree canvas for Orca, with sticky notes, dependency arrows, and an experimental cat-paw design for Git history.

Pawprint Board 讓你把工作區、便利貼和依賴放在同一張畫布，先存本機，需要分享時再交出畫布檔。

**目前是開發預覽。** 這次提交包含外掛入口、畫布資料模型、文件存檔骨架和設計稿。開發中的編輯器先顯示畫布的 JSON，便貼 UI、真實 worktree、分享流程及貓掌 Git 圖各依規格實作與驗證。

## 開發預覽

需要 Orca 桌面版 1.4.248 或更新版本。從公開 GitHub repo 安裝開發中的版本：

```sh
orca plugin install yuipan0611/pawprint-board@main
```

Orca 會顯示此版本的執行權限與確認步驟。啟用後，在 Orca 建立 `Pawprint Board` 檔案，或開啟 `fixtures/empty.worktree-board.json` 的副本。

在自己的 checkout 開發：

```sh
orca plugin check .
orca plugin test .
orca plugin dev watch .
```

TypeScript 入口由 Orca 載入。此小樣的本機編輯器可直接開發；若未來引入 React，會另行記錄打包方式。

## 文件

- [產品規格與驗收](docs/specs/pawprint-board.md)
- [介面方向與貓掌設計](docs/design/pawprint-board/README.md)
- [本機保存與分享決策](docs/discussions/2026-12-08-storage-and-sharing.md)
- [Orca 的社群上架流程](https://api.onorca.dev/plugins/add)

[MIT License](LICENSE)
