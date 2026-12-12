<h1 align="center">Pawprint Board</h1>

<p align="center">
  <a href="../../README.md"><kbd>English</kbd></a> ·
  <a href="zh-tw.md"><kbd>繁體中文</kbd></a> ·
  <a href="zh-cn.md"><kbd>简体中文</kbd></a> ·
  <kbd>日本語 ✓</kbd>
</p>

Pawprint Board は **Orca Desktop 向けのコミュニティ製プラグイン**です。別の Git ワークツリーでの修正を待っているときは、両方のワークツリーをボードに置き、修正する側から待っている側へ矢印を引けます。理由を書いた付箋をピン留めしておけば、後から見た人にも依存関係が伝わります。ボードはローカルの `.worktree-board.json` ファイルとしてチームで共有できます。

[Orca マーケットプレイスの掲載状況](https://orca.dev/plugins/yuipan0611/pawprint-board) · [GitHub のソースコード](https://github.com/yuipan0611/pawprint-board) · [使い方の詳細（英語）](../../README.md#using-the-board)

上部の「付箋を追加」で1枚のメモを書けます。「枠でまとめる」を選び、複数のカードをドラッグで囲みます。タイトルをドラッグするとグループ全体が移動します。付箋の中心が枠線を越えるとグループに入ったり外れたりします。

## デモ

決済画面のリニューアルは、API のレート制限の修正待ちです。修正用のカードを動かすと、赤い **blocks** の矢印も追従します。続いて **Git** パネルで「Add rate-limit budget」のコミットを選ぶと、変更された 2 つのファイルを確認できます。

![カードを動かすと依存関係の矢印が追従し、Git パネルに選んだコミットの変更ファイルが表示される。](../screenshots/worktree-demo.gif)

サンプルデータを使い、Orca ホストを模した Chromium 環境で実際のエディターの操作を収録しました。[Orca Desktop でのスクリーンショット](../screenshots/orca-example-board.png)

## Orca で試す

Orca Desktop 1.4.276 以降が必要です。ターミナルで開発プレビュー版をインストールし、Orca のタブバーの **+** から **Pawprint Board (example)** を選ぶと、サンプルのボードが開きます。

```sh
orca plugin install yuipan0611/pawprint-board@main
```

Git パネルでは、ブランチの選択、現在のコミットへの移動、フェッチ、プル、プッシュ、再読み込みができます。プルは早送りのみで、プッシュは Git の設定上の送信先が画面に表示された追跡先と一致するときだけ実行されます。ボタンにポインターを合わせるか、Tab キーでフォーカスすると説明が表示されます。

コミット行の右側では、照準が現在のチェックアウト先、分岐アイコンがほかのローカルブランチ、雲がリモート追跡ブランチを表します。マークにポインターを合わせるか Tab キーでフォーカスすると、完全な名前を確認できます。

GitHub Issues からメンテナーの [@yuipan0611](https://github.com/yuipan0611) に連絡できます。[不具合を報告する](https://github.com/yuipan0611/pawprint-board/issues/new?template=bug-report-ja.yml) · [質問や改善案を送る](https://github.com/yuipan0611/pawprint-board/issues/new?template=feedback-ja.yml)
