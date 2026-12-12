// Panel dimensions belong to this view. Cards, links and the saved board never depend on them.
type Side = 'left' | 'right'
type Action = 'show' | 'hide' | 'resize'
type Copy = Record<Side, Record<Action, readonly [string, string]>>
const translations: Record<'en' | 'zh-Hant' | 'zh-Hans' | 'ja', Copy> = {
  en: {
    left: {
      show: ['Show Git tree', 'Open the Git history panel.'],
      hide: ['Hide Git tree', 'Collapse Git history to give the canvas more room.'],
      resize: ['Resize Git tree', 'Drag the divider or use the arrow keys to change the panel width.']
    },
    right: {
      show: ['Show pins', 'Open the list of pinned notes.'],
      hide: ['Hide pins', 'Collapse the pinned notes panel to give the canvas more room.'],
      resize: ['Resize pins', 'Drag the divider or use the arrow keys to change the panel width.']
    }
  },
  'zh-Hant': {
    left: {
      show: ['展開 Git 樹', '打開 Git 歷史面板。'],
      hide: ['收合 Git 樹', '收起 Git 歷史面板，讓畫布更寬。'],
      resize: ['調整 Git 樹寬度', '拖曳分隔線或按左右方向鍵調整面板寬度。']
    },
    right: {
      show: ['展開釘選', '打開釘選便條清單。'],
      hide: ['收合釘選', '收起釘選欄，讓畫布更寬。'],
      resize: ['調整釘選欄寬度', '拖曳分隔線或按左右方向鍵調整面板寬度。']
    }
  },
  'zh-Hans': {
    left: {
      show: ['展开 Git 树', '打开 Git 历史面板。'],
      hide: ['收起 Git 树', '收起 Git 历史面板，给画布腾出空间。'],
      resize: ['调整 Git 树宽度', '拖动分隔线或按左右方向键调整面板宽度。']
    },
    right: {
      show: ['展开置顶便签', '打开置顶便签列表。'],
      hide: ['收起置顶便签', '收起置顶便签栏，给画布腾出空间。'],
      resize: ['调整便签栏宽度', '拖动分隔线或按左右方向键调整面板宽度。']
    }
  },
  ja: {
    left: {
      show: ['Git ツリーを開く', 'Git 履歴パネルを表示します。'],
      hide: ['Git ツリーを閉じる', 'Git 履歴パネルを閉じてキャンバスを広げます。'],
      resize: ['Git ツリーの幅を変更', '境界線をドラッグするか、左右の矢印キーで幅を変更します。']
    },
    right: {
      show: ['ピン留めを開く', 'ピン留めしたメモの一覧を表示します。'],
      hide: ['ピン留めを閉じる', '一覧を閉じてキャンバスを広げます。'],
      resize: ['一覧の幅を変更', '境界線をドラッグするか、左右の矢印キーで幅を変更します。']
    }
  }
}

function language(locale: string) {
  try {
    const lang = new Intl.Locale(locale.replace(/_/g, '-'))
    if (lang.language === 'zh') return lang.maximize().script === 'Hant' ? 'zh-Hant' : 'zh-Hans'
    if (lang.language === 'ja') return 'ja'
  } catch {
    /* Orca can omit its locale in standalone previews. */
  }
  return 'en'
}

const styles = `
.pb.board-panels { position:relative; grid-template-columns:var(--left-pane,0px) minmax(0,1fr) var(--right-pane,0px)!important; grid-template-rows:minmax(0,1fr) }
.pb.board-panels > .canvas { grid-area:1/2; min-width:0 }
.pb.board-panels > .sidebar { grid-area:1/3; overflow:auto }
.pb.board-panels > .gitpanel, .pb.board-panels[data-sidebar] > .git-history { grid-area:1/1; position:relative; inset:auto; width:100%; max-width:none; max-height:100%; height:100%; overflow:auto; border-radius:0; z-index:auto }
.pb.board-panels[data-git="closed"] .git-canvas { display:none }
.pb.board-panels .panel-control { position:absolute; z-index:6; top:50%; transform:translateY(-50%); }
.pb.board-panels .panel-control.left { left:7px }
.pb.board-panels .panel-control.right { right:7px }
.panel-control button { display:flex; align-items:center; gap:5px; min-height:32px; padding:4px 8px; border:1px solid var(--border-strong); color:var(--text); background:var(--surface); border-radius:6px; font:600 12px/1.3 system-ui; cursor:pointer; box-shadow:var(--shadow) }
.panel-control button svg { width:16px; height:16px; flex:none }
.panel-control.right button svg { order:1 }
.panel-control.left button[aria-expanded="true"] svg, .panel-control.right button[aria-expanded="false"] svg { transform:scaleX(-1) }
.panel-divider { position:absolute; z-index:5; top:0; bottom:0; width:8px; cursor:col-resize; touch-action:none }
.panel-divider.left { left:0 } .panel-divider.right { right:0 }
.panel-divider:before { content:""; position:absolute; inset:0 3px; background:var(--border-strong) }
.panel-divider:hover:before,.panel-divider:focus-visible:before { background:var(--accent) }
.panel-control button:focus-visible,.panel-divider:focus-visible { outline:2px solid var(--accent); outline-offset:-2px }
.panel-help { position:absolute; top:100%; width:max-content; max-width:min(240px,100% + 120px); padding-top:3px; cursor:default; z-index:10 }
.panel-help > span { display:block; background:var(--surface); color:var(--text); border:1px solid var(--border-strong); border-radius:6px; padding:7px 9px; font:12px/1.45 system-ui; box-shadow:var(--shadow); }
.panel-help strong { display:block }
.right .panel-help { right:0 } .left .panel-help { left:0 }
.panel-divider .panel-help { top:58%; width:155px; max-width:70vw }
@container (max-width:430px) { .panel-control button span { display:none } }
.pb.board-panels > .canvas { container-type:inline-size }
`
let nextId = 0

export function mountBoardPanels(
  app: HTMLElement,
  canvas: HTMLElement,
  pins: HTMLElement,
  git?: { element: HTMLElement; change(open: boolean): void }
) {
  const locale =
    (globalThis as { orca?: { locale?: string } }).orca?.locale || document.documentElement.lang || 'en'
  const copy = translations[language(locale)]
  const style = document.createElement('style')
  style.textContent = styles
  app.prepend(style)
  app.classList.add('board-panels')
  const widths = { left: 380, right: 248 }
  const expanded = { left: false, right: false }
  const buttons = new Map<Side, HTMLButtonElement>()
  const grips = new Map<Side, HTMLElement>()
  const labels = new Map<Side, (open: boolean) => void>()
  function maxWidth(side: Side) {
    const available = app.clientWidth
    const other = side === 'left' ? 'right' : 'left'
    return Math.max(0, Math.floor((available - Math.min(200, available * 0.35)) * (expanded[other] ? 0.5 : 1)))
  }
  function layout() {
    for (const [side, grip] of grips) {
      const max = maxWidth(side),
        min = Math.min(145, max)
      const width = Math.max(min, Math.min(widths[side], max))
      app.style.setProperty('--' + side + '-pane', (expanded[side] ? width : 0) + 'px')
      grip.setAttribute('aria-valuemin', String(min))
      grip.setAttribute('aria-valuemax', String(max))
      grip.setAttribute('aria-valuenow', String(width))
    }
  }
  function setOpen(side: Side, open: boolean) {
    if (!buttons.has(side) || expanded[side] === open) return
    expanded[side] = open
    app.dataset[side === 'left' ? 'git' : 'sidebar'] = open ? 'open' : 'closed'
    labels.get(side)!(open)
    grips.get(side)!.hidden = !open
    layout()
    if (side === 'left') git?.change(open)
  }
  function add(side: Side, pane: HTMLElement) {
    const id = 'board-pane-' + ++nextId
    pane.id = id
    const holder = document.createElement('div')
    holder.className = 'panel-control ' + side
    const button = document.createElement('button')
    button.type = 'button'
    button.innerHTML =
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg><span></span>'
    button.setAttribute('aria-controls', id)
    holder.append(button)
    const grip = document.createElement('div')
    grip.className = 'panel-divider ' + side
    grip.tabIndex = 0
    grip.hidden = true
    grip.setAttribute('role', 'separator')
    grip.setAttribute('aria-orientation', 'vertical')
    grip.setAttribute('aria-controls', id)
    canvas.append(grip, holder)
    const updateLabel = attachHint(holder, button, id + '-toggle')
    attachHint(grip, grip, id + '-size')(copy[side].resize)
    const update = (open: boolean) => {
      const words = copy[side][open ? 'hide' : 'show']
      updateLabel(words)
      button.querySelector('span')!.textContent = words[0]
      button.setAttribute('aria-expanded', String(open))
    }
    labels.set(side, update)
    buttons.set(side, button)
    grips.set(side, grip)
    update(false)
    button.addEventListener('click', () => setOpen(side, !expanded[side]))
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()
    })
    for (const node of [holder, grip]) {
      for (const type of ['pointerdown', 'dblclick']) node.addEventListener(type, (e) => e.stopPropagation())
    }
    const sign = side === 'left' ? 1 : -1
    function resize(width: number) {
      const max = maxWidth(side)
      widths[side] = Math.min(max, Math.max(Math.min(max, 145), width))
      layout()
    }
    let drag: { id: number; x: number; width: number } | undefined
    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.target !== grip) return
      event.preventDefault()
      grip.focus()
      drag = { id: event.pointerId, x: event.clientX, width: pane.getBoundingClientRect().width }
      grip.setPointerCapture(event.pointerId)
    })
    grip.addEventListener('pointermove', (event) => {
      if (drag?.id === event.pointerId) resize(drag.width + sign * (event.clientX - drag.x))
    })
    grip.addEventListener('lostpointercapture', () => {
      drag = undefined
    })
    grip.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      const width = pane.getBoundingClientRect().width
      resize(
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? maxWidth(side)
            : width + sign * (event.key === 'ArrowRight' ? 16 : -16)
      )
    })
  }
  app.dataset.sidebar = 'closed'
  app.dataset.git = 'closed'
  add('right', pins)
  if (git) add('left', git.element)
  new ResizeObserver(layout).observe(app)
  layout()
  return {
    setOpen,
    focus(side: Side) {
      buttons.get(side)?.focus()
    }
  }
}

function attachHint(holder: HTMLElement, control: HTMLElement, id: string) {
  const hint = document.createElement('div')
  hint.className = 'panel-help'
  hint.hidden = true
  hint.id = id
  hint.setAttribute('role', 'tooltip')
  const inner = document.createElement('span')
  const title = document.createElement('strong')
  title.setAttribute('aria-hidden', 'true')
  const text = document.createTextNode('')
  inner.append(title, text)
  hint.append(inner)
  holder.append(hint)
  control.setAttribute('aria-describedby', id)
  function show() {
    hint.hidden = false
  }
  function leave() {
    if (!holder.matches(':hover') && document.activeElement !== control) hint.hidden = true
  }
  holder.addEventListener('pointerenter', show)
  holder.addEventListener('pointerleave', leave)
  control.addEventListener('focus', show)
  control.addEventListener('blur', leave)
  function dismiss(event: KeyboardEvent) {
    if (event.key !== 'Escape' || hint.hidden) return
    hint.hidden = true
    event.stopImmediatePropagation()
    event.preventDefault()
  }
  // A mouse-opened hint must also dismiss when the canvas still owns keyboard focus.
  holder.ownerDocument.addEventListener('keydown', dismiss, true)
  return (pair: readonly [string, string]) => {
    control.setAttribute('aria-label', pair[0])
    title.textContent = pair[0]
    text.textContent = pair[1]
  }
}
