# Pawprint Board design notes

The canvas takes cues from Knovum's spacing, compact toolbar, and connection handles that appear when you select a card. A pinned note remains on the canvas and gets a shortcut in the sidebar. The background choices are white, warm paper, and dark.

The following images are illustrative ImageGen concepts.

- [Combined canvas with cat-paw Git history, linked sticky notes, and pinning](combined-canvas-concept.png)
- [Connection handles and pinned notes](worktree-board-connect-and-pin.png)
- [Six natural coats and a branch reuse example](git-graph-cat-paw-palette-preview.png)
- [Straight and gently curved arms side by side](git-graph-cat-paws-straight-vs-curve.png)

The Git study uses straight arms of a consistent width, rounded paw pads, and soft colored-pencil outlines. A paw marks the branch tip. Selecting it highlights that path and shows its latest commit.

The combined view keeps the Git history beside the board. Git parent links stay inside the history view. The board keeps its own dependency and reference links between worktree cards and sticky notes.

Branch paths can reuse six natural coats. Names, markings, and selection help readers track dense graphs. As a path grows, the renderer can add new markings of the same scale, choosing them from a fixed set with a deterministic per-path sequence.

[Palette and rendering rules](git-graph-cat-paw-palette.md) · [Product requirements](../../specs/pawprint-board.md)

設計工具列和操作元件時，請依照[四語元件與操作提示規格](../../specs/component-localization.md)。Git 面板的六個操作已接上四語提示，使用目前 Orca 的介面語言。

## 卡片盒與便利貼

「新增便利貼」在白板上放一張可編輯的便條。「框選成卡片盒」旁邊使用帶標題條的框線圖示；選取後會提示拖曳框住要整理的卡片。畫框時以虛線標出即將加入的卡片，放手完成這一次分組。拖曳既有卡片時，接收它的盒子會亮起。

標題條使用分區色，盒身保留透出畫布點格的淡底。拖動標題可帶走盒內卡片，盒外便利貼可以單獨移動，也可以用虛線連回盒子。點選標題可改名、換色、調整大小或解散。便利貼與盒子的紙色取自試作的八款 Post-it 色票。

[珊瑚紅與草綠稿](boxes-coral-green.png) · [紫與珊瑚紅稿](boxes-violet-coral.png) · [可編輯的公開範例](../../../fixtures/card-boxes.worktree-board.json)

[Orca 桌面繁中畫面](../../screenshots/orca-card-boxes.png)
