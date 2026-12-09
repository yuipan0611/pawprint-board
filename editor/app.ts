// The Pawprint Board canvas: DOM, pointer gestures and the sidebar. Board data changes only through
// the pure functions in model.ts; this file decides when a change is a preview (during a drag) and
// when it is committed (undo step + document edit).

import './protocol'
import type { WorktreeRow } from './protocol'
import * as G from './geometry'
import type { Camera, Point } from './geometry'
import * as M from './model'
import type { Board, Edge, EdgeKind, Item, Side, TextConflict, WorktreeRef } from './model'
import { createGitPanel } from './gitpanel'
import { STYLES } from './styles'

export type BoardDoc = {
  readonly value: Board
  readonly readOnly: boolean
  change(next: Board): void
  onReplace(handler: (value: Board) => void): unknown
}

type Selection = { kind: 'item' | 'edge'; id: string } | null
type Gesture =
  | { type: 'pan'; start: Point; camera: Camera; moved: boolean }
  | { type: 'move'; id: string; start: Point; origin: Point; before: Board; moved: boolean }
  | { type: 'connect'; fromId: string; side: Side; pointer: Point; target?: { id: string; side: Side } }
type Popover =
  | { type: 'worktrees'; rebindId?: string }
  | { type: 'pr'; id: string }
  | null

const ICON = {
  branch:
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="6" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M6 7.2v9.6M18 10.2c0 4-6 3.6-11.2 6.6"/></svg>',
  pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 2.5l6 6-2.1.7-3.6 3.6.4 4.6-1.6 1.6-4.2-4.2-5.3 5.3-1.1-1.1 5.3-5.3-4.2-4.2L6.7 7.9l4.6.4 3.6-3.6z"/></svg>',
  arrow:
    '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8.5V1.5M2 4.5l3-3 3 3"/></svg>',
  note: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 4h14v10l-6 6H5z"/><path d="M13 20v-6h6"/></svg>',
  paw: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><ellipse cx="5.5" cy="10" rx="2.2" ry="2.8"/><ellipse cx="9.5" cy="5.5" rx="2.2" ry="2.8"/><ellipse cx="14.5" cy="5.5" rx="2.2" ry="2.8"/><ellipse cx="18.5" cy="10" rx="2.2" ry="2.8"/><path d="M12 11.5c3.6 0 6.4 3.6 6.2 6.2-.2 2.8-3.6 2.4-6.2 2.4s-6 .4-6.2-2.4c-.2-2.6 2.6-6.2 6.2-6.2z"/></svg>',
  close: '×'
}
const SIDE_ROTATION: Record<Side, number> = { top: 0, right: 90, bottom: 180, left: 270 }

export function mountBoard(
  root: HTMLElement,
  doc: BoardDoc,
  initialWarning?: string,
  onConflicts?: (listener: (conflicts: TextConflict[]) => void) => void
) {
  const style = document.createElement('style')
  style.textContent = STYLES
  document.head.append(style)

  // ---- state ----------------------------------------------------------------------------------
  let board = doc.value
  let camera: Camera = { x: 0, y: 0, zoom: 1 }
  let selection: Selection = null
  let gesture: Gesture | null = null
  let editing: { id: string; originalText: string | null } | null = null
  let popover: Popover = null
  let notice: string | undefined = initialWarning
  let worktrees: WorktreeRow[] | undefined
  let worktreeError: string | undefined
  let worktreesLoading = false
  let flashId: string | undefined
  // Each step remembers the board before and after one local edit, so undo can revert just that
  // edit even if an agent wrote to the file in between (see M.revertEdit).
  type Step = { before: Board; after: Board }
  const undoStack: Step[] = []
  const redoStack: Step[] = []
  /** Memo texts changed both here and outside; the file keeps outside, these keep both versions. */
  let conflicts: TextConflict[] = []
  const readOnly = doc.readOnly

  // ---- DOM skeleton ---------------------------------------------------------------------------
  root.innerHTML = ''
  const app = el('div', 'pb')
  const canvas = el('div', 'canvas')
  canvas.tabIndex = 0
  const world = el('div', 'world')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.classList.add('edges')
  const labels = el('div', 'labels')
  const itemsLayer = el('div', 'items')
  world.append(svg, itemsLayer, labels)
  const overlay = el('div', 'overlay')
  const empty = el('div', 'empty')
  empty.innerHTML =
    '<strong>An empty board</strong>Double-click to add a note, or add a worktree from the toolbar.<br>Select a card and drag one of its arrows to link it.'
  canvas.append(world, empty, overlay)
  const sidebar = el('aside', 'sidebar')
  const gitPanel = createGitPanel({
    preferredProject: () => board.items.find((item) => item.worktree?.project)?.worktree?.project,
    onClose: () => toggleGit(false)
  })
  app.dataset.git = 'closed'
  app.append(gitPanel.element, canvas, sidebar)
  root.append(app)

  const itemEls = new Map<string, HTMLElement>()

  // ---- commits --------------------------------------------------------------------------------
  function commit(next: Board, before: Board = board) {
    if (readOnly || next === before) {
      board = next
      render()
      return
    }
    undoStack.push({ before, after: next })
    if (undoStack.length > 200) undoStack.shift()
    redoStack.length = 0
    board = next
    doc.change(board)
    render()
  }

  function preview(next: Board) {
    board = next
    render()
  }

  function undo() {
    const step = undoStack.pop()
    if (!step) return
    redoStack.push(step)
    board = M.revertEdit(board, step.after, step.before)
    if (selection && !exists(selection)) selection = null
    doc.change(board)
    render()
  }

  function redo() {
    const step = redoStack.pop()
    if (!step) return
    undoStack.push(step)
    board = M.revertEdit(board, step.before, step.after)
    if (selection && !exists(selection)) selection = null
    doc.change(board)
    render()
  }

  function exists(sel: NonNullable<Selection>): boolean {
    return sel.kind === 'item'
      ? board.items.some((item) => item.id === sel.id)
      : board.edges.some((edge) => edge.id === sel.id)
  }

  onConflicts?.((incoming) => {
    const ids = new Set(incoming.map((conflict) => conflict.id))
    conflicts = [...conflicts.filter((conflict) => !ids.has(conflict.id)), ...incoming]
    // Close the editor on that note: the file's text shows on the card and the draft
    // waits in the panel, so further typing cannot quietly overwrite the outside change.
    if (editing && ids.has(editing.id)) editing = null
    render()
  })

  /** Keeps one side of a memo conflict as a normal, undoable edit. */
  function resolveConflict(conflict: TextConflict, text: string | undefined) {
    conflicts = conflicts.filter((candidate) => candidate !== conflict)
    if (editing?.id === conflict.id) editing = null
    const item = board.items.find((candidate) => candidate.id === conflict.id)
    if (text !== undefined && item && item.text !== text) commit(M.setText(board, conflict.id, text))
    else render()
  }

  doc.onReplace((value) => {
    // Orca saves within about a second, so a draft being typed is often already on disk. An
    // outside write that then replaces the note's text merges with no conflict, while the open
    // textarea still holds the draft and the next key press would write it back over the
    // outside text. Treat that as a conflict too: close the editor and offer both versions.
    const draft = editing ? board.items.find((item) => item.id === editing?.id) : undefined
    const incoming = draft ? value.items.find((item) => item.id === draft.id) : undefined
    if (draft && incoming && (incoming.text ?? '') !== (draft.text ?? '')) {
      conflicts = [
        ...conflicts.filter((conflict) => conflict.id !== draft.id),
        { id: draft.id, base: draft.text ?? '', outside: incoming.text ?? '', mine: draft.text ?? '' }
      ]
      editing = null
    }
    const move = gesture?.type === 'move' ? gesture : undefined
    const previewed = move && board.items.find((item) => item.id === move.id)
    board = value
    if (move) {
      const saved = value.items.find((item) => item.id === move.id)
      if (!saved) gesture = null
      else {
        // Undo and cancel should restore the newest saved board, with only the drag removed.
        move.before = value
        if (!move.moved) move.origin = { x: saved.x, y: saved.y }
        else if (previewed) board = M.moveItem(M.bringToFront(value, move.id), move.id, previewed.x, previewed.y)
      }
    }
    // An open conflict shows what the file holds now, not what it held when the conflict began.
    conflicts = conflicts.map((conflict) => {
      const item = board.items.find((candidate) => candidate.id === conflict.id)
      return item && (item.text ?? '') !== conflict.outside ? { ...conflict, outside: item.text ?? '' } : conflict
    })
    if (selection && !exists(selection)) selection = null
    if (editing && !board.items.some((item) => item.id === editing?.id)) editing = null
    render()
  })

  // ---- helpers --------------------------------------------------------------------------------
  function viewport() {
    return { w: canvas.clientWidth || 800, h: canvas.clientHeight || 600 }
  }
  function localPoint(event: { clientX: number; clientY: number }): Point {
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  function viewCenterWorld(): Point {
    const { w, h } = viewport()
    return G.screenToWorld(camera, { x: w / 2, y: h / 2 })
  }
  /** Nudges a new item off any item already at that spot, so repeated adds stay visible. */
  function freeSpot(center: Point, size: { w: number; h: number }): Point {
    let spot = { ...center }
    for (let i = 0; i < 20; i += 1) {
      const rect = { x: spot.x - size.w / 2, y: spot.y - size.h / 2, ...size }
      const hit = board.items.some((item) => Math.abs(item.x - rect.x) < 24 && Math.abs(item.y - rect.y) < 24)
      if (!hit) return spot
      spot = { x: spot.x + 28, y: spot.y + 28 }
    }
    return spot
  }
  function selectedItem(): Item | undefined {
    return selection?.kind === 'item' ? board.items.find((item) => item.id === selection?.id) : undefined
  }
  function selectedEdge(): Edge | undefined {
    return selection?.kind === 'edge' ? board.edges.find((edge) => edge.id === selection?.id) : undefined
  }
  function knownIds(): Set<string> | undefined {
    return worktrees ? new Set(worktrees.map((row) => row.id)) : undefined
  }

  // ---- actions --------------------------------------------------------------------------------
  function addNoteAt(center: Point, pin = false) {
    if (readOnly) return
    if (editing) finishEditing()
    const { board: next, id } = M.addNote(board, freeSpot(center, M.NOTE_SIZE), { pin })
    board = next
    selection = { kind: 'item', id }
    editing = { id, originalText: null }
    render()
  }

  /** Ends note editing: a note left blank is dropped; anything else becomes one undo step. */
  function finishEditing() {
    if (!editing) return
    const { id, originalText } = editing
    editing = null
    const cleaned = M.discardIfBlank(board, id)
    // Build the undo baseline from the current board so it includes any outside updates.
    const before = originalText === null
      ? M.removeItem(board, id)
      : M.setText(board, id, originalText)
    if (!cleaned.items.some((item) => item.id === id) && selection?.id === id) selection = null
    if (M.serializeBoard(cleaned) !== M.serializeBoard(before)) commit(cleaned, before)
    else {
      board = cleaned
      if (!readOnly && M.serializeBoard(doc.value) !== M.serializeBoard(board)) doc.change(board)
      render()
    }
  }

  function startEditing(id: string) {
    if (readOnly) return
    const item = board.items.find((candidate) => candidate.id === id)
    if (!item || item.kind !== 'note') return
    selection = { kind: 'item', id }
    editing = { id, originalText: item.text ?? '' }
    render()
  }

  function deleteSelection() {
    if (readOnly || !selection) return
    const next = selection.kind === 'item' ? M.removeItem(board, selection.id) : M.removeEdge(board, selection.id)
    selection = null
    commit(next)
  }

  function focusNote(id: string) {
    const item = board.items.find((candidate) => candidate.id === id)
    if (!item) return
    camera = G.centerOn(item, viewport(), Math.max(camera.zoom, 0.8))
    selection = { kind: 'item', id }
    flashId = id
    render()
    setTimeout(() => {
      if (flashId === id) {
        flashId = undefined
        render()
      }
    }, 1200)
  }

  function fit() {
    camera = G.fitCamera(board.items, viewport())
    render()
  }

  function zoomBy(factor: number, at?: Point) {
    const { w, h } = viewport()
    camera = G.zoomAt(camera, at ?? { x: w / 2, y: h / 2 }, camera.zoom * factor)
    render()
  }

  function toggleGit(open = app.dataset.git !== 'open') {
    app.dataset.git = open ? 'open' : 'closed'
    if (open) gitPanel.show()
    render()
  }

  async function loadWorktrees(force = false) {
    if (worktreesLoading || (worktrees && !force)) return
    const bridge = (globalThis as { orca?: typeof orca }).orca?.plugin
    if (!bridge) {
      worktreeError = 'unavailable'
      render()
      return
    }
    worktreesLoading = true
    render()
    try {
      const result = await bridge.request('worktrees.list', undefined, { timeoutMs: 8000 })
      worktrees = result.worktrees
      worktreeError = undefined
    } catch (error) {
      worktreeError = (error as { code?: string }).code ?? 'action_failed'
    } finally {
      worktreesLoading = false
      render()
    }
  }

  async function openWorktree(item: Item) {
    const id = item.worktree?.workspaceId
    const bridge = (globalThis as { orca?: typeof orca }).orca?.plugin
    if (!id || !bridge) return
    try {
      await bridge.request('worktree.open', { workspaceId: id })
    } catch (error) {
      const code = (error as { code?: string }).code ?? 'action_failed'
      notice = `Could not open this worktree (${code}). If it is on another machine, rebind the card.`
      render()
    }
  }

  async function openPr(url: string) {
    const shell = (globalThis as { orca?: typeof orca }).orca?.shell
    if (!shell) {
      notice = `Opening links needs the Orca desktop app. PR: ${url}`
      render()
      return
    }
    try {
      await shell.openExternal(url)
    } catch (error) {
      notice = `Could not open the PR link (${(error as { code?: string }).code ?? 'action_failed'}).`
      render()
    }
  }

  async function exportCopy() {
    const files = (globalThis as { orca?: typeof orca }).orca?.files
    if (!files) {
      notice = 'Export needs the Orca desktop app. You can also share the .worktree-board.json file itself.'
      render()
      return
    }
    const base = (board.title ?? 'board').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'board'
    try {
      await files.saveAs({
        suggestedName: `${base}.worktree-board.json`,
        mimeType: 'application/json',
        data: M.serializeBoard(M.exportBoard(board))
      })
    } catch (error) {
      notice = `Export failed (${(error as { code?: string }).code ?? 'action_failed'}).`
      render()
    }
  }

  function pickWorktree(row: WorktreeRow) {
    const ref: WorktreeRef = {
      name: row.name,
      branch: row.branch ?? '(detached)',
      source: 'orca',
      workspaceId: row.id
    }
    if (row.project) ref.project = row.project
    const rebindId = popover?.type === 'worktrees' ? popover.rebindId : undefined
    popover = null
    if (rebindId) {
      commit(M.bindWorktree(board, rebindId, ref))
      return
    }
    const { board: next, id } = M.addWorktree(board, freeSpot(viewCenterWorld(), M.WORKTREE_SIZE), ref)
    selection = { kind: 'item', id }
    commit(next)
  }

  function addManualWorktree(name: string, branch: string) {
    const ref: WorktreeRef = { name, branch: branch || name, source: 'manual' }
    const rebindId = popover?.type === 'worktrees' ? popover.rebindId : undefined
    popover = null
    if (rebindId) {
      commit(M.bindWorktree(board, rebindId, ref))
      return
    }
    const { board: next, id } = M.addWorktree(board, freeSpot(viewCenterWorld(), M.WORKTREE_SIZE), ref)
    selection = { kind: 'item', id }
    commit(next)
  }

  // ---- pointer gestures -----------------------------------------------------------------------
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.button !== 1) return
    const target = event.target as HTMLElement
    if (target.closest('.float, .popover, .notice, .conflicts')) return
    const point = localPoint(event)
    const worldPoint = G.screenToWorld(camera, point)

    const handle = target.closest<HTMLElement>('[data-handle]')
    if (handle && !readOnly) {
      const fromId = handle.dataset.item as string
      gesture = { type: 'connect', fromId, side: handle.dataset.handle as Side, pointer: worldPoint }
      canvas.setPointerCapture(event.pointerId)
      event.preventDefault()
      render()
      return
    }

    if (popover) popover = null

    const edgeHit = target.closest<Element>('[data-edge]')
    if (edgeHit) {
      if (editing) finishEditing()
      selection = { kind: 'edge', id: (edgeHit as HTMLElement).dataset.edge as string }
      render()
      return
    }

    const itemEl = target.closest<HTMLElement>('[data-item]')
    if (itemEl && event.button === 0) {
      const id = itemEl.dataset.item as string
      if (editing?.id === id) return // clicks inside the textarea stay there
      if (target.closest('button')) return // pin and PR buttons handle their own click
      if (editing) finishEditing()
      const item = board.items.find((candidate) => candidate.id === id)
      if (!item) return
      selection = { kind: 'item', id }
      if (!readOnly) {
        gesture = { type: 'move', id, start: worldPoint, origin: { x: item.x, y: item.y }, before: board, moved: false }
        canvas.setPointerCapture(event.pointerId)
      }
      render()
      return
    }

    if (editing) finishEditing()
    selection = null
    gesture = { type: 'pan', start: point, camera, moved: false }
    canvas.setPointerCapture(event.pointerId)
    canvas.focus()
    render()
  })

  canvas.addEventListener('pointermove', (event) => {
    if (!gesture) return
    const point = localPoint(event)
    if (gesture.type === 'pan') {
      gesture.moved = true
      camera = { ...gesture.camera, x: gesture.camera.x + point.x - gesture.start.x, y: gesture.camera.y + point.y - gesture.start.y }
      render()
    } else if (gesture.type === 'move') {
      const worldPoint = G.screenToWorld(camera, point)
      const dx = worldPoint.x - gesture.start.x
      const dy = worldPoint.y - gesture.start.y
      if (!gesture.moved && Math.hypot(dx, dy) * camera.zoom < 3) return
      if (!gesture.moved) gesture.before = board
      gesture.moved = true
      preview(M.moveItem(M.bringToFront(board, gesture.id), gesture.id, gesture.origin.x + dx, gesture.origin.y + dy))
    } else {
      gesture.pointer = G.screenToWorld(camera, point)
      gesture.target = G.snapTarget(board.items, gesture.pointer, camera.zoom, gesture.fromId)
      render()
    }
  })

  function endGesture(cancelled: boolean) {
    const current = gesture
    gesture = null
    if (!current) return
    if (current.type === 'move') {
      if (cancelled) preview(current.before)
      else if (current.moved) commit(board, current.before)
      else render()
    } else if (current.type === 'connect') {
      if (!cancelled && current.target) {
        const { board: next, id } = M.connect(board, { id: current.fromId, side: current.side }, current.target)
        if (id) selection = { kind: 'edge', id }
        commit(next)
      } else {
        render()
      }
    } else {
      render()
    }
  }

  canvas.addEventListener('pointerup', () => endGesture(false))
  canvas.addEventListener('pointercancel', () => endGesture(true))

  canvas.addEventListener('dblclick', (event) => {
    // A press on a card captures the pointer, and Chromium then aims the click and
    // double-click at the canvas itself. Look up what is really under the pointer.
    const target = (document.elementFromPoint(event.clientX, event.clientY) ?? event.target) as HTMLElement
    if (target.closest('.float, .popover, .notice, .conflicts, button')) return
    const itemEl = target.closest<HTMLElement>('[data-item]')
    if (itemEl) {
      startEditing(itemEl.dataset.item as string)
      return
    }
    if (target.closest('[data-edge]')) return
    addNoteAt(G.screenToWorld(camera, localPoint(event)))
  })

  canvas.addEventListener(
    'wheel',
    (event) => {
      if ((event.target as HTMLElement).closest('.popover, textarea')) return
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) {
        zoomBy(Math.exp(-event.deltaY * 0.01), localPoint(event))
      } else {
        camera = { ...camera, x: camera.x - event.deltaX, y: camera.y - event.deltaY }
        render()
      }
    },
    { passive: false }
  )

  document.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement
    const typing = target.tagName === 'TEXTAREA' || target.tagName === 'INPUT'
    const mod = event.metaKey || event.ctrlKey
    if (event.key === 'Escape') {
      if (editing) {
        event.preventDefault()
        finishEditing()
      } else if (gesture) {
        endGesture(true)
      } else if (popover) {
        popover = null
        render()
      } else if (selection) {
        selection = null
        render()
      }
      return
    }
    if (typing) {
      if (editing && mod && event.key === 'Enter') finishEditing()
      return
    }
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
    } else if (mod && event.key.toLowerCase() === 'y') {
      event.preventDefault()
      redo()
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (selection) {
        event.preventDefault()
        deleteSelection()
      }
    } else if (event.key === 'Enter') {
      const item = selectedItem()
      if (item?.kind === 'note') {
        event.preventDefault()
        startEditing(item.id)
      }
    } else if (!mod && (event.key === '=' || event.key === '+')) zoomBy(1.2)
    else if (!mod && event.key === '-') zoomBy(1 / 1.2)
    else if (!mod && event.key === '0') fit()
  })

  new ResizeObserver(() => render()).observe(canvas)

  // ---- rendering ------------------------------------------------------------------------------
  function render() {
    app.dataset.bg = board.background
    world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`
    const grid = G.GRID_SPACING * camera.zoom * (camera.zoom < 0.5 ? 2 : 1)
    canvas.style.backgroundSize = `${grid}px ${grid}px`
    canvas.style.backgroundPosition = `${camera.x}px ${camera.y}px`
    canvas.classList.toggle('panning', gesture?.type === 'pan' && gesture.moved)
    canvas.classList.toggle('connecting', gesture?.type === 'connect')
    empty.style.display = board.items.length ? 'none' : ''
    renderItems()
    renderEdges()
    renderOverlay()
    renderSidebar()
  }

  function renderItems() {
    const seen = new Set<string>()
    const known = knownIds()
    const dropTarget = gesture?.type === 'connect' ? gesture.target?.id : undefined
    board.items.forEach((item, index) => {
      seen.add(item.id)
      let node = itemEls.get(item.id)
      if (!node) {
        node = el('div', 'item')
        node.dataset.item = item.id
        itemEls.set(item.id, node)
      }
      if (itemsLayer.children[index] !== node) itemsLayer.insertBefore(node, itemsLayer.children[index] ?? null)
      node.style.left = `${item.x}px`
      node.style.top = `${item.y}px`
      node.style.width = `${item.w}px`
      node.style.height = `${item.h}px`
      node.classList.toggle('note', item.kind === 'note')
      node.classList.toggle('card', item.kind === 'worktree')
      node.classList.toggle('selected', selection?.kind === 'item' && selection.id === item.id)
      node.classList.toggle('drop-target', dropTarget === item.id)
      node.classList.toggle('pinned', board.pins.includes(item.id))
      if (flashId === item.id) node.classList.add('flash')
      else node.classList.remove('flash')
      if (item.kind === 'note') renderNote(node, item)
      else renderCard(node, item, M.worktreeStatus(item, known))
    })
    for (const [id, node] of itemEls) {
      if (!seen.has(id)) {
        node.remove()
        itemEls.delete(id)
      }
    }
  }

  function renderNote(node: HTMLElement, item: Item) {
    node.dataset.color = item.color ?? 'yellow'
    const isEditing = editing?.id === item.id
    const pinned = board.pins.includes(item.id)
    const signature = JSON.stringify([isEditing, isEditing ? '' : item.text, pinned, readOnly])
    if (node.dataset.sig === signature) return
    node.dataset.sig = signature
    node.innerHTML = ''
    if (!readOnly) {
      const pin = el('button', 'pin')
      pin.innerHTML = ICON.pin
      pin.title = pinned ? 'Unpin' : 'Pin to the sidebar'
      pin.setAttribute('aria-label', pin.title)
      pin.addEventListener('click', (event) => {
        event.stopPropagation()
        commit(M.togglePin(board, item.id))
      })
      node.append(pin)
    }
    if (isEditing) {
      const area = document.createElement('textarea')
      area.value = item.text ?? ''
      area.placeholder = 'Write a note…'
      area.setAttribute('aria-label', 'Note text')
      area.addEventListener('input', () => {
        board = M.setText(board, item.id, area.value)
        doc.change(board) // so Orca's own save includes text still being typed
      })
      area.addEventListener('blur', () => {
        if (editing?.id === item.id) finishEditing()
      })
      node.append(area)
      // Focus now, so keys pressed right after creating the note land in it.
      area.focus()
      area.setSelectionRange(area.value.length, area.value.length)
    } else {
      const text = el('div', 'text')
      text.textContent = item.text?.trim() ? item.text : 'Empty note'
      text.classList.toggle('placeholder', !item.text?.trim())
      node.append(text)
    }
  }

  function renderCard(node: HTMLElement, item: Item, status: M.WorktreeStatus) {
    const ref = item.worktree as WorktreeRef
    const signature = JSON.stringify([ref, item.prUrl, status])
    if (node.dataset.sig === signature) return
    node.dataset.sig = signature
    node.innerHTML = ''
    const glyph = el('div', 'glyph')
    glyph.innerHTML = ICON.branch
    const body = el('div', 'body')
    const name = el('div', 'name')
    name.textContent = ref.name
    name.title = ref.name
    const branch = el('div', 'branch')
    branch.textContent = ref.branch
    branch.title = ref.branch
    const meta = el('div', 'meta')
    const badge = el('span', 'badge')
    if (status === 'example') {
      badge.classList.add('example')
      badge.textContent = 'Example'
      badge.title = 'Example data shipped with Pawprint Board. Rebind it to one of your worktrees.'
    } else if (status === 'manual') {
      badge.classList.add('manual')
      badge.textContent = 'Not linked'
      badge.title = 'Entered by hand. Rebind it to open the worktree from the board.'
    } else if (status === 'missing') {
      badge.classList.add('missing')
      badge.textContent = 'Needs rebind'
      badge.title = 'Orca on this machine does not list this worktree. Its notes and lines are kept.'
    } else {
      badge.classList.add('linked')
      badge.textContent = ref.project ?? ''
    }
    if (badge.textContent) meta.append(badge)
    const pr = item.prUrl ? M.parsePrUrl(item.prUrl) : undefined
    if (pr) {
      const link = el('button', 'pr')
      link.textContent = `PR #${pr.number}`
      link.title = pr.url
      link.addEventListener('click', (event) => {
        event.stopPropagation()
        void openPr(pr.url)
      })
      meta.append(link)
    }
    body.append(name, branch, meta)
    node.append(glyph, body)
  }

  function renderEdges() {
    const parts: string[] = [
      '<defs>',
      '<marker id="arrow-blocks" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--accent)"/></marker>',
      '<marker id="arrow-refs" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="var(--ref)" stroke-width="1.6"/></marker>',
      '</defs>'
    ]
    labels.innerHTML = ''
    for (const edge of board.edges) {
      const ends = G.edgeEndpoints(board, edge)
      if (!ends) continue
      const d = G.edgePath(ends.from, edge.fromSide, ends.to, edge.toSide)
      const selected = selection?.kind === 'edge' && selection.id === edge.id
      parts.push(
        `<path class="line ${edge.kind}${selected ? ' selected' : ''}" d="${d}" marker-end="url(#arrow-${edge.kind})"/>`,
        `<path class="hit" data-edge="${escapeAttr(edge.id)}" d="${d}"/>`
      )
      const mid = G.edgeMidpoint(ends.from, edge.fromSide, ends.to, edge.toSide)
      const label = el('div', `edge-label ${edge.kind}${selected ? ' selected' : ''}`)
      label.dataset.edge = edge.id
      label.textContent = edge.kind === 'blocks' ? 'blocks' : 'refs'
      label.style.left = `${mid.x}px`
      label.style.top = `${mid.y}px`
      label.style.transform = `translate(-50%, -50%) scale(${1 / camera.zoom})`
      labels.append(label)
    }
    const connecting = gesture?.type === 'connect' ? gesture : undefined
    if (connecting) {
      const from = board.items.find((item) => item.id === connecting.fromId)
      if (from) {
        const start = G.sideAnchor(from, connecting.side)
        const snap = connecting.target
        const targetItem = snap && board.items.find((item) => item.id === snap.id)
        const end = targetItem && snap ? G.sideAnchor(targetItem, snap.side) : connecting.pointer
        const d = G.edgePath(start, connecting.side, end, snap?.side)
        parts.push(`<path class="preview${snap ? ' snapped' : ''}" d="${d}"/>`)
        parts.push(`<circle class="preview-end" cx="${end.x}" cy="${end.y}" r="${4 / camera.zoom}"/>`)
      }
    }
    svg.innerHTML = parts.join('')
  }

  function renderConflict(conflict: TextConflict) {
    const box = el('div', 'conflict')
    box.setAttribute('role', 'alert')
    const title = el('strong')
    title.textContent = 'This note was changed outside while you edited it'
    const hint = el('p')
    hint.textContent = 'The file keeps the outside text. Your draft is kept here until you choose.'
    const versions = el('div', 'versions')
    for (const [label, value] of [
      ['Saved in the file', conflict.outside],
      ['Your draft', conflict.mine]
    ] as const) {
      const column = el('div', 'version')
      const heading = el('span', 'label')
      heading.textContent = label
      const body = el('pre')
      body.textContent = value
      column.append(heading, body)
      versions.append(column)
    }
    const actions = el('div', 'actions')
    actions.append(
      // The board already holds the file's latest text, which may be newer than this snapshot.
      button('Keep file text', () => resolveConflict(conflict, undefined)),
      button('Use my draft', () => resolveConflict(conflict, conflict.mine), { disabled: readOnly }),
      button('Show note', () => focusNote(conflict.id))
    )
    box.append(title, hint, versions, actions)
    return box
  }

  function renderOverlay() {
    for (const child of Array.from(overlay.children)) if (child !== popoverEl) child.remove()
    overlay.append(renderToolbar(), renderZoombar())
    if (notice) {
      const box = el('div', 'notice')
      const text = el('span')
      text.textContent = notice
      const close = el('button')
      close.textContent = '×'
      close.setAttribute('aria-label', 'Dismiss')
      close.addEventListener('click', () => {
        notice = undefined
        render()
      })
      box.append(text, close)
      overlay.append(box)
    }
    const open = conflicts.filter((conflict) => board.items.some((item) => item.id === conflict.id))
    if (open.length) {
      const stack = el('div', 'conflicts')
      stack.append(...open.map(renderConflict))
      overlay.append(stack)
    }

    const item = selectedItem()
    if (item && !gesture && !editing) {
      if (!readOnly) {
        for (const side of G.SIDES) {
          const center = G.worldToScreen(camera, G.connectorControlCenter(item, side, camera.zoom))
          const handle = el('button', 'handle')
          handle.dataset.handle = side
          handle.dataset.item = item.id
          handle.setAttribute('aria-label', `Link from the ${side} side`)
          handle.title = 'Drag to another card or note to link it'
          handle.innerHTML = ICON.arrow
          ;(handle.firstElementChild as HTMLElement).style.transform = `rotate(${SIDE_ROTATION[side]}deg)`
          handle.style.left = `${center.x}px`
          handle.style.top = `${center.y}px`
          overlay.append(handle)
        }
      }
      overlay.append(renderItemBar(item))
    }
    const edge = selectedEdge()
    if (edge && !gesture) {
      const ends = G.edgeEndpoints(board, edge)
      if (ends) overlay.append(renderEdgeBar(edge, G.edgeMidpoint(ends.from, edge.fromSide, ends.to, edge.toSide)))
    }
    if (popover) {
      // Rebuild the popover only when what it shows changes, so a re-render never wipes typing.
      const key = JSON.stringify([popover, worktrees?.length, worktreeError, worktreesLoading])
      if (!popoverEl || popoverKey !== key) {
        popoverEl?.remove()
        popoverEl = renderPopover()
        popoverKey = key
        overlay.append(popoverEl)
      }
    } else {
      popoverEl?.remove()
      popoverEl = undefined
      popoverKey = ''
    }
  }
  let popoverEl: HTMLElement | undefined
  let popoverKey = ''

  function button(label: string, onClick: () => void, options: { title?: string; className?: string; html?: string; disabled?: boolean } = {}) {
    const node = el('button', `btn ${options.className ?? ''}`)
    node.type = 'button' // never a form's default (submit) button
    if (options.html) node.innerHTML = options.html
    else node.textContent = label
    node.title = options.title ?? label
    node.setAttribute('aria-label', options.title ?? label)
    if (options.disabled) node.disabled = true
    // Keep focus where it is (an open note) so the press does not first blur and re-render.
    node.addEventListener('mousedown', (event) => event.preventDefault())
    node.addEventListener('click', (event) => {
      event.stopPropagation()
      onClick()
    })
    return node
  }

  function renderToolbar() {
    const bar = el('div', 'float toolbar')
    if (!readOnly) {
      bar.append(
        button('Note', () => addNoteAt(viewCenterWorld()), { html: `${ICON.note}<span>Note</span>`, title: 'Add a note' }),
        button('Note + pin', () => addNoteAt(viewCenterWorld(), true), {
          html: `${ICON.pin}<span>Note + pin</span>`,
          title: 'Create a note and pin it to the sidebar'
        }),
        button('Worktree', () => {
          popover = popover?.type === 'worktrees' && !popover.rebindId ? null : { type: 'worktrees' }
          if (popover) void loadWorktrees(true)
          render()
        }, { html: `${ICON.branch.replace(/22/g, '14')}<span>Worktree</span>`, title: 'Add a worktree card', className: popover?.type === 'worktrees' && !popover.rebindId ? 'on' : '' }),
        el('span', 'sep')
      )
    }
    for (const bg of M.BACKGROUNDS) {
      const swatch = button(bg, () => commit(M.setBackground(board, bg)), {
        html: `<span class="swatch" data-bg="${bg}"></span>`,
        title: `${bg === 'paper' ? 'Warm paper' : bg === 'white' ? 'White' : 'Dark'} background`,
        className: `icon${board.background === bg ? ' on' : ''}`,
        disabled: readOnly
      })
      bar.append(swatch)
    }
    bar.append(el('span', 'sep'), button('Export…', () => void exportCopy(), { title: 'Save a copy of this board to share' }))
    bar.append(
      button('Git', () => toggleGit(), {
        html: `${ICON.paw}<span>Git</span>`,
        title: 'Show or hide the Git history',
        className: app.dataset.git === 'open' ? 'on' : ''
      })
    )
    bar.append(
      button('Pins', () => {
        app.dataset.sidebar = app.dataset.sidebar === 'closed' ? 'open' : 'closed'
        render()
      }, { title: 'Show or hide pinned notes', className: app.dataset.sidebar === 'closed' ? '' : 'on' })
    )
    return bar
  }

  function renderZoombar() {
    const bar = el('div', 'float zoombar')
    const value = el('span', 'zoom-value')
    value.textContent = `${Math.round(camera.zoom * 100)}%`
    bar.append(
      button('−', () => zoomBy(1 / 1.2), { title: 'Zoom out', className: 'icon' }),
      value,
      button('+', () => zoomBy(1.2), { title: 'Zoom in', className: 'icon' }),
      el('span', 'sep'),
      button('Fit', fit, { title: 'Fit the board (0)' })
    )
    if (!readOnly) {
      bar.append(
        button('Undo', undo, { title: 'Undo (⌘Z)', disabled: !undoStack.length }),
        button('Redo', redo, { title: 'Redo (⇧⌘Z)', disabled: !redoStack.length })
      )
    }
    return bar
  }

  function placeAbove(bar: HTMLElement, worldTop: Point) {
    const screen = G.worldToScreen(camera, worldTop)
    bar.style.left = `${screen.x}px`
    bar.style.top = `${Math.max(40, screen.y - 40)}px`
  }

  function renderItemBar(item: Item) {
    const bar = el('div', 'float selbar')
    placeAbove(bar, { x: item.x + item.w / 2, y: item.y })
    if (item.kind === 'note') {
      if (!readOnly) {
        for (const color of M.NOTE_COLORS) {
          bar.append(
            button(color, () => commit(M.setNoteColor(board, item.id, color)), {
              html: `<span class="swatch" data-color="${color}"></span>`,
              title: `${color[0].toUpperCase()}${color.slice(1)} note`,
              className: `icon${item.color === color ? ' on' : ''}`
            })
          )
        }
        bar.append(el('span', 'sep'))
        bar.append(button('Edit', () => startEditing(item.id), { title: 'Edit text (Enter)' }))
        const pinned = board.pins.includes(item.id)
        bar.append(button(pinned ? 'Unpin' : 'Pin', () => commit(M.togglePin(board, item.id)), { className: pinned ? 'on' : '' }))
      }
    } else {
      const ref = item.worktree as WorktreeRef
      const status = M.worktreeStatus(item, knownIds())
      const canOpen = ref.source === 'orca' && status !== 'missing'
      bar.append(button('Open', () => void openWorktree(item), {
        title: canOpen ? 'Show this worktree in Orca' : 'Rebind this card to a worktree on this machine first',
        disabled: !canOpen
      }))
      if (!readOnly) {
        bar.append(
          button(item.prUrl ? 'PR link' : 'Add PR', () => {
            popover = { type: 'pr', id: item.id }
            render()
          }, { title: 'Attach an existing GitHub pull request URL' }),
          button('Rebind', () => {
            popover = { type: 'worktrees', rebindId: item.id }
            void loadWorktrees(true)
            render()
          }, { title: 'Point this card at another worktree; its lines and PR link stay' })
        )
      }
    }
    if (!readOnly) bar.append(el('span', 'sep'), button('Delete', deleteSelection, { className: 'danger', title: 'Delete (⌫)' }))
    return bar
  }

  function renderEdgeBar(edge: Edge, mid: Point) {
    const bar = el('div', 'float selbar')
    const screen = G.worldToScreen(camera, mid)
    bar.style.left = `${screen.x}px`
    bar.style.top = `${screen.y - 18}px`
    const kinds: EdgeKind[] = ['blocks', 'refs']
    for (const kind of kinds) {
      bar.append(
        button(kind === 'blocks' ? 'Blocks' : 'Reference', () => commit(M.setEdgeKind(board, edge.id, kind)), {
          className: edge.kind === kind ? 'on' : '',
          disabled: readOnly,
          title: kind === 'blocks' ? 'The start blocks the end' : 'Related, not blocking'
        })
      )
    }
    if (!readOnly) bar.append(el('span', 'sep'), button('Delete', deleteSelection, { className: 'danger', title: 'Delete line (⌫)' }))
    return bar
  }

  function renderPopover() {
    const box = el('div', 'popover')
    box.addEventListener('pointerdown', (event) => event.stopPropagation())
    box.addEventListener('dblclick', (event) => event.stopPropagation())
    if (popover?.type === 'pr') {
      const item = board.items.find((candidate) => candidate.id === (popover as { id: string }).id)
      const anchor = item ? G.worldToScreen(camera, { x: item.x, y: item.y + item.h }) : { x: 80, y: 80 }
      box.style.left = `${Math.max(8, anchor.x)}px`
      box.style.top = `${anchor.y + 12}px`
      box.innerHTML = '<h3>Pull request</h3><p>Paste the URL of an existing GitHub pull request. Nothing is fetched.</p>'
      const form = document.createElement('form')
      const input = document.createElement('input')
      input.placeholder = 'https://github.com/owner/repo/pull/123'
      input.value = item?.prUrl ?? ''
      input.setAttribute('aria-label', 'Pull request URL')
      const actions = el('div', 'actions')
      const remove = button('Remove', () => {
        if (item) commit(M.setPrUrl(board, item.id, undefined))
        popover = null
        render()
      }, { disabled: !item?.prUrl })
      const save = el('button', 'btn primary') as HTMLButtonElement
      save.type = 'submit'
      save.textContent = 'Save'
      actions.append(remove, save)
      form.append(input, actions)
      form.addEventListener('submit', (event) => {
        event.preventDefault()
        const parsed = M.parsePrUrl(input.value)
        if (!parsed || !item) {
          input.setAttribute('aria-invalid', 'true')
          return
        }
        popover = null
        commit(M.setPrUrl(board, item.id, parsed.url))
      })
      box.append(form)
      requestAnimationFrame(() => input.focus())
      return box
    }

    // worktree picker (add or rebind)
    const rebindId = popover?.type === 'worktrees' ? popover.rebindId : undefined
    const rebinding = rebindId ? board.items.find((item) => item.id === rebindId) : undefined
    box.style.left = '50%'
    box.style.top = '56px'
    box.style.transform = 'translateX(-50%)'
    const heading = el('h3')
    heading.textContent = rebinding ? `Rebind “${rebinding.worktree?.name ?? ''}”` : 'Add a worktree'
    box.append(heading)
    if (worktreesLoading && !worktrees) {
      const p = el('p')
      p.textContent = 'Reading Orca’s worktrees…'
      box.append(p)
    } else if (worktreeError && !worktrees) {
      const p = el('p')
      p.textContent =
        worktreeError === 'unavailable'
          ? 'Orca’s worktree list is not available here. Add a card by hand below.'
          : `Orca did not share its worktree list (${worktreeError}). Approve Pawprint Board’s worktree access in Settings → Plugins, or add a card by hand.`
      box.append(p)
    } else if (worktrees) {
      const onBoard = new Set(board.items.map((item) => item.worktree?.workspaceId).filter(Boolean))
      const wanted = rebinding?.worktree?.branch
      const rows = [...worktrees].sort((a, b) => Number(b.branch === wanted) - Number(a.branch === wanted))
      if (!rows.length) {
        const p = el('p')
        p.textContent = 'Orca lists no Git worktrees yet.'
        box.append(p)
      }
      for (const row of rows) {
        const node = el('button', 'row') as HTMLButtonElement
        node.innerHTML = '<div class="r1"></div><div class="r2"></div>'
        ;(node.firstElementChild as HTMLElement).textContent = `${row.name}${onBoard.has(row.id) ? ' · on board' : ''}`
        ;(node.lastElementChild as HTMLElement).textContent = [row.branch ?? '(detached)', row.project].filter(Boolean).join(' · ')
        node.addEventListener('click', () => pickWorktree(row))
        box.append(node)
      }
    }
    box.append(el('hr'))
    const manual = el('p')
    manual.textContent = rebinding ? 'Or type a name and branch:' : 'Or add one by hand (not linked to Orca):'
    const form = document.createElement('form')
    const nameInput = document.createElement('input')
    nameInput.placeholder = 'Name, e.g. checkout-redesign'
    nameInput.setAttribute('aria-label', 'Worktree name')
    const branchInput = document.createElement('input')
    branchInput.placeholder = 'Branch, e.g. feat/checkout'
    branchInput.setAttribute('aria-label', 'Branch')
    const actions = el('div', 'actions')
    const add = el('button', 'btn primary') as HTMLButtonElement
    add.type = 'submit'
    add.textContent = rebinding ? 'Rebind' : 'Add card'
    actions.append(add)
    form.append(nameInput, branchInput, actions)
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const name = nameInput.value.trim()
      if (!name) {
        nameInput.setAttribute('aria-invalid', 'true')
        return
      }
      addManualWorktree(name, branchInput.value.trim())
    })
    box.append(manual, form)
    return box
  }

  function renderSidebar() {
    sidebar.innerHTML = ''
    const header = el('header')
    header.innerHTML = `${ICON.pin}<span>Pinned notes</span>`
    const count = el('span', 'count')
    count.textContent = board.pins.length ? String(board.pins.length) : ''
    header.append(count)
    sidebar.append(header)
    if (!board.pins.length) {
      const hint = el('div', 'pins-empty')
      hint.textContent = 'Pin a note to list it here. Its place on the canvas does not change.'
      sidebar.append(hint)
    }
    const list = el('ul', 'pins')
    for (const id of board.pins) {
      const note = board.items.find((item) => item.id === id)
      if (!note) continue
      const row = el('li')
      const go = el('button', 'go')
      go.title = 'Show this note on the canvas'
      const swatch = el('span', 'swatch')
      swatch.dataset.color = note.color ?? 'yellow'
      const text = el('span', 't')
      text.textContent = (note.text ?? '').split('\n')[0].trim() || 'Empty note'
      go.append(swatch, text)
      go.addEventListener('click', () => focusNote(id))
      row.append(go)
      if (!readOnly) {
        const unpin = el('button', 'unpin')
        unpin.textContent = '×'
        unpin.title = 'Unpin (the note stays on the canvas)'
        unpin.setAttribute('aria-label', 'Unpin')
        unpin.addEventListener('click', () => commit(M.togglePin(board, id)))
        row.append(unpin)
      }
      list.append(row)
    }
    sidebar.append(list)
    const footer = el('footer')
    footer.innerHTML = readOnly
      ? 'Read-only board.'
      : 'Double-click: new note<br>Drag an arrow to link · <kbd>Esc</kbd> cancels<br><kbd>⌫</kbd> delete · <kbd>⌘Z</kbd> undo · <kbd>0</kbd> fit'
    sidebar.append(footer)
  }

  // ---- start ----------------------------------------------------------------------------------
  requestAnimationFrame(() => {
    camera = G.fitCamera(board.items, viewport())
    render()
  })
  render()
  if (board.items.some((item) => item.worktree?.source === 'orca')) void loadWorktrees()

  return {
    get board() {
      return board
    },
    get camera() {
      return camera
    }
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  return node
}

function escapeAttr(value: string): string {
  return value.replace(/[&"<>]/g, (char) => `&#${char.charCodeAt(0)};`)
}
