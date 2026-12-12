import type { ActionStatus, RemoteAction } from './protocol'

export type Tool = 'branches' | 'locate' | RemoteAction | 'refresh'
export type Locale = 'en' | 'zh-Hant' | 'zh-Hans' | 'ja'
export type RefKind = 'current' | 'upstream' | 'local' | 'remote' | 'tag'
type Copy = {
  graph: string; refs: Record<RefKind, string>
  tools: Record<Tool, [string, string]>
  auto: string; all: string; current: string; working: string; ready: string;
  done: Record<RemoteAction, string>
  status: Record<Exclude<ActionStatus, 'done'>, string>
}

const copies: Record<Locale, Copy> = {
  en: {
    graph: 'Graph', refs: { current: 'Current checkout', upstream: 'Tracked upstream', local: 'Local branch', remote: 'Remote-tracking branch', tag: 'Tag' },
    tools: {
      branches: ['Branches', 'Choose which history to show. Auto follows the current branch and its upstream.'],
      locate: ['Locate current commit', 'Scroll to the commit currently checked out in this project.'],
      fetch: ['Fetch', 'Download new commits from all remotes. Your current branch and files stay as they are.'],
      pull: ['Pull', 'Update the current branch and its files from its upstream. Fast-forward only. Stops if there are edits or the branches have diverged.'],
      push: ['Push', 'Send the current branch’s commits to its tracked remote branch. Uncommitted edits stay on your computer.'],
      refresh: ['Refresh graph', 'Redraw the graph using the Git history already on your computer.']
    },
    auto: 'Auto', all: 'All branches', current: 'Current commit', working: 'Working…', ready: 'Current branch',
    done: { fetch: 'Fetch complete. Remote history refreshed.', pull: 'Pull complete. Local files updated.', push: 'Push complete. Remote branch updated.' },
    status: { unchanged: 'Already up to date.', diverged: 'The branches have diverged. Inspect their histories before integrating the changes.', noRemote: 'This project has no configured remote.', noUpstream: 'Check out a branch that tracks a remote branch.', pushMismatch: 'Push stopped. Check your Git push settings. The push destination must match the tracked branch shown above.', dirty: 'Commit or stash local changes before pulling.', moved: 'The current branch or its upstream changed. Check the target and try again.', busy: 'Another Git operation is running.', failed: 'Git could not finish. Check the connection, access and branch history, then refresh.' }
  },
  'zh-Hant': {
    graph: '圖表', refs: { current: '目前簽出位置', upstream: '目前分支的追蹤目標', local: '本機分支', remote: '遠端追蹤分支', tag: '標籤' },
    tools: {
      branches: ['分支', '選擇圖表顯示的紀錄。「自動」顯示目前分支及其追蹤的遠端分支。'],
      locate: ['定位目前的提交', '捲動到這個專案目前簽出的那一筆提交。'],
      fetch: ['Fetch · 擷取', '從所有遠端下載新的提交紀錄。目前分支和正在編輯的檔案會保持原樣。'],
      pull: ['Pull · 拉取', '從追蹤的遠端分支更新目前分支和檔案。只允許快轉，有未提交的變更或兩邊已分歧時會停下。'],
      push: ['Push · 推送', '把目前分支已提交的修改送到它追蹤的遠端分支。未提交的編輯會留在電腦上。'],
      refresh: ['重新整理圖表', '用電腦上已有的 Git 紀錄更新畫面。']
    },
    auto: '自動', all: '所有分支', current: '目前的提交', working: '處理中…', ready: '目前分支',
    done: { fetch: '擷取完成，已重新讀取遠端紀錄。', pull: '拉取完成，工作區檔案已更新。', push: '推送完成，遠端分支已更新。' },
    status: { unchanged: '已經是最新狀態。', diverged: '兩邊的進度已分歧。請先檢查分支紀錄，再決定如何整合。', noRemote: '這個專案尚未設定遠端。', noUpstream: '請切換到已追蹤遠端分支的本機分支。', pushMismatch: '已停止推送。請檢查 Git 推送設定，目的地必須與上方顯示的遠端追蹤分支相同。', dirty: '請先提交或暫存工作區變更，再拉取。', moved: '目前分支或追蹤目標已變動，請確認後再試。', busy: '另一個 Git 操作正在執行。', failed: 'Git 未能完成操作。請檢查連線、存取權和分支是否已分歧，再重新整理。' }
  },
  'zh-Hans': {
    graph: '图表', refs: { current: '当前检出位置', upstream: '当前分支的跟踪目标', local: '本地分支', remote: '远程跟踪分支', tag: '标签' },
    tools: {
      branches: ['分支', '选择图中显示的记录。“自动”显示当前分支及其跟踪的远程分支。'],
      locate: ['定位当前提交', '滚动到此项目当前检出的那次提交。'],
      fetch: ['Fetch · 获取', '从所有远程仓库下载新的提交记录。当前分支和正在编辑的文件会保持原样。'],
      pull: ['Pull · 拉取', '从跟踪的远程分支更新当前分支和文件。仅允许快进，有未提交的改动或分支已经分叉时会停止。'],
      push: ['Push · 推送', '将当前分支已提交的更改发送到它跟踪的远程分支。未提交的编辑会保留在本机。'],
      refresh: ['刷新图表', '用本机已有的 Git 记录更新图表。']
    },
    auto: '自动', all: '所有分支', current: '当前提交', working: '处理中…', ready: '当前分支',
    done: { fetch: '获取完成，已刷新远程记录。', pull: '拉取完成，工作区文件已更新。', push: '推送完成，远程分支已更新。' },
    status: { unchanged: '已经是最新状态。', diverged: '两边的进度已分叉。请先检查分支记录，再决定如何整合。', noRemote: '此项目尚未配置远程仓库。', noUpstream: '请切换到已跟踪远程分支的本地分支。', pushMismatch: '已停止推送。请检查 Git 推送设置，目标必须与上方显示的远程跟踪分支相同。', dirty: '请先提交或储藏本地更改，再拉取。', moved: '当前分支或跟踪目标已更改，请确认后重试。', busy: '另一个 Git 操作正在进行。', failed: 'Git 未能完成操作。请检查连接、访问权限和分支是否已分叉，再刷新。' }
  },
  ja: {
    graph: 'グラフ', refs: { current: '現在のチェックアウト先', upstream: '現在の上流ブランチ', local: 'ローカルブランチ', remote: 'リモート追跡ブランチ', tag: 'タグ' },
    tools: {
      branches: ['ブランチ', '表示する履歴を選びます。「自動」は現在のブランチとその上流ブランチを表示します。'],
      locate: ['現在のコミットを表示', 'このプロジェクトでチェックアウト中のコミットまでスクロールします。'],
      fetch: ['Fetch（フェッチ）', 'すべてのリモートから新しいコミットを取得します。現在のブランチと作業中のファイルはそのままです。'],
      pull: ['Pull（プル）', '上流の変更を取り込み、現在のブランチとファイルを更新します。早送りのみで、未コミットの変更や履歴の分岐があれば停止します。'],
      push: ['Push（プッシュ）', '現在のブランチのコミットを追跡先のリモートブランチに送ります。未コミットの変更は手元に残ります。'],
      refresh: ['グラフを更新', '手元にある Git の履歴を読み直してグラフを更新します。']
    },
    auto: '自動', all: 'すべてのブランチ', current: '現在のコミット', working: '処理中…', ready: '現在のブランチ',
    done: { fetch: 'フェッチが完了し、リモートの履歴を読み込みました。', pull: 'プルが完了し、作業ファイルを更新しました。', push: 'プッシュが完了し、リモートブランチを更新しました。' },
    status: { unchanged: 'すでに最新の状態です。', diverged: '履歴が分岐しています。両方の履歴を確認してから統合してください。', noRemote: 'リモートが設定されていません。', noUpstream: 'リモートを追跡しているブランチに切り替えてください。', pushMismatch: 'プッシュを中止しました。Git のプッシュ先が上に表示された追跡先と一致するか確認してください。', dirty: 'プルする前に、手元の変更をコミットするかスタッシュしてください。', moved: '現在のブランチか追跡先が変わりました。確認してやり直してください。', busy: '別の Git 操作を実行中です。', failed: 'Git の操作を完了できませんでした。接続、権限、履歴の分岐を確認して更新してください。' }
  }
}

export function boardLocale(tag = 'en'): Locale {
  const [language, ...parts] = tag.toLowerCase().replace(/_/g, '-').split('-')
  if (language === 'ja') return 'ja'
  if (language !== 'zh') return 'en'
  const script = parts.find(part => part === 'hant' || part === 'hans')
  const traditional = script ? script === 'hant' : parts.some(part => ['tw', 'hk', 'mo'].includes(part))
  return traditional ? 'zh-Hant' : 'zh-Hans'
}

export function gitCopy(tag = 'en'): Copy {
  return copies[boardLocale(tag)]
}
