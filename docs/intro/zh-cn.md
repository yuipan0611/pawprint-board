<h1 align="center">Pawprint Board</h1>

<p align="center">
  <a href="../../README.md"><kbd>English</kbd></a> ·
  <a href="zh-tw.md"><kbd>繁體中文</kbd></a> ·
  <kbd>简体中文 ✓</kbd> ·
  <a href="ja.md"><kbd>日本語</kbd></a>
</p>

Pawprint Board 是 **Orca Desktop 的社区插件**。如果一个功能要等另一个 Git 工作树里的修复完成才能上线，你可以把两个工作树放到画布上，从修复任务画一条箭头指向等待它的功能，再固定一张便签写明原因。画布保存在本地的 `.worktree-board.json` 文件中，你可以把它分享给团队。

[Orca 插件市场收录状态](https://orca.dev/plugins/yuipan0611/pawprint-board) · [GitHub 源代码](https://github.com/yuipan0611/pawprint-board) · [完整英文指南](../../README.md#using-the-board)

上方的「新增便签」用来写一张便签。「框选为卡片盒」可以拖出一个框，将多张卡片分组。拖动标题可以移动整组，将便签的中心拖过框线即可加入或移出。

## 操作演示

结账页面的改版正在等待 API 限流问题修复。拖动修复任务的工作树卡片时，红色的 **blocks** 箭头会跟着移动。接着打开 **Git** 面板，点选「Add rate-limit budget」这次提交，就能看到它改动了哪两个文件。

![拖动工作树卡片时依赖线随之移动，然后在 Git 面板查看所选提交改动的文件。](../screenshots/worktree-demo.gif)

这段动画使用示例数据，在 Chromium 中运行插件编辑器，并模拟 Orca 宿主环境。[查看 Orca 桌面的实际截图](../screenshots/orca-example-board.png)

## 在 Orca 中试用

需要 Orca Desktop 1.4.276 或更高版本。在终端运行以下命令安装开发预览版，然后点击 Orca 标签栏的 **+**，选择 **Pawprint Board (example)** 打开示例画布。

```sh
orca plugin install yuipan0611/pawprint-board@main
```

Git 面板可选择分支、定位当前提交、获取、拉取、推送和刷新。拉取仅允许快进，只有 Git 的推送目标与面板上显示的跟踪分支一致时才会推送。将鼠标移到按钮上，或按 Tab 聚焦，即可阅读操作说明。

提交行右侧用靶心标记当前检出位置，用分支图标标记其他本地分支，用云朵标记远程跟踪分支。将鼠标停在标记上或按 Tab 聚焦即可查看完整名称。

你可以通过 GitHub Issues 联系维护者 [@yuipan0611](https://github.com/yuipan0611)。[报告问题](https://github.com/yuipan0611/pawprint-board/issues/new?template=bug-report-zh-cn.yml) · [提问或建议改进](https://github.com/yuipan0611/pawprint-board/issues/new?template=feedback-zh-cn.yml)
