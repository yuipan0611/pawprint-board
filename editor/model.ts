// Board document stored in a `.worktree-board.json` file. Pure functions only: no DOM, no Orca.
// Every update returns a new board so the editor can hand it to `doc.change` as-is.

export type Background = 'white' | 'paper' | 'dark'
export type Side = 'top' | 'right' | 'bottom' | 'left'
export type EdgeKind = 'blocks' | 'refs'

/**
 * Display data for a worktree card.
 * - `fixture`: example data shipped with the plugin, never read from Orca.
 * - `orca`: picked from Orca's workspace list; `workspaceId` is only valid on the machine that
 *   picked it, so a shared board shows the card as "needs rebind" elsewhere.
 * - `manual`: typed in by hand, not linked to any Orca workspace.
 * Paths are never stored, so a board file can be shared without leaking local folders.
 */
export type WorktreeRef = {
  name: string
  branch: string
  source: 'fixture' | 'orca' | 'manual'
  workspaceId?: string
  project?: string
}

export type Item = {
  id: string
  kind: 'note' | 'worktree' | 'box'
  x: number
  y: number
  w: number
  h: number
  text?: string
  color?: string
  /** A card's explicit membership. Boxes share the canvas coordinates of their members. */
  boxId?: string
  worktree?: WorktreeRef
  /** An existing pull request URL, entered by hand. Worktree cards only. */
  prUrl?: string
}

export type Edge = { id: string; from: string; to: string; fromSide: Side; toSide: Side; kind: EdgeKind }

export const BOARD_FORMAT = 'pawprint-board'
// Format 2 belongs to the separate design-version canvas prototype.
export const BOARD_VERSION = 3

export type Board = {
  format: typeof BOARD_FORMAT
  version: typeof BOARD_VERSION
  title?: string
  background: Background
  items: Item[]
  edges: Edge[]
  /** Note ids, newest pin first. Pinning is presentation only: it never moves or copies the note. */
  pins: string[]
}

export const BACKGROUNDS: readonly Background[] = ['white', 'paper', 'dark']
export const NOTE_SIZE = { w: 200, h: 140 }
export const WORKTREE_SIZE = { w: 260, h: 112 }
export const MIN_BOX_SIZE = { w: 120, h: 72 }
// Screen approximations sampled from “Paper Colors”, p. 22 of the 2026 3M promotional catalog.
// The source and sampling method are recorded in docs/design/pawprint-board/README.md.
export const POST_IT_COLORS = [
  { name: '金絲雀黃', hex: '#FFF9B9' },
  { name: '標準粉', hex: '#F0DEDF' },
  { name: '再生紙綠', hex: '#C3DFDA' },
  { name: '再生紙藍', hex: '#A3C5E7' },
  { name: '亮綠', hex: '#BCD474' },
  { name: '亮粉', hex: '#DF7399' },
  { name: '亮黃', hex: '#F8CD57' },
  { name: '亮橙', hex: '#E79261' }
] as const

export function postItColor(value: unknown) {
  if (typeof value !== 'string') return undefined
  const hex = value.toUpperCase()
  return POST_IT_COLORS.find((color) => color.hex === hex)
}

export const NOTE_COLORS = ['yellow', 'green', 'blue', 'pink', 'violet'] as const

export function emptyBoard(): Board {
  return { format: BOARD_FORMAT, version: BOARD_VERSION, background: 'paper', items: [], edges: [], pins: [] }
}

export type ParseResult = { board: Board; warning?: string }

/** Reads any file text into a valid board; unknown or broken fields fall back instead of throwing. */
export function parseBoard(text: string): Board {
  return parseBoardWithWarning(text).board
}

export function parseBoardWithWarning(text: string): ParseResult {
  let raw: unknown
  let warning: string | undefined
  try {
    raw = text.trim() ? JSON.parse(text) : {}
  } catch {
    raw = {}
    warning = 'This file is not valid JSON. Editing it will replace it with a new board.'
  }
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<Board> & { version?: unknown }
  if (typeof value.version === 'number' && value.version > 1 && value.version !== BOARD_VERSION) {
    warning = `This board uses a different or newer Pawprint Board format (v${value.version}). Fields this editor does not know are dropped on save.`
  }
  const items = Array.isArray(value.items) ? value.items.filter(isItem).map(cleanItem) : []
  const boxIds = new Set(items.filter((item) => item.kind === 'box').map((item) => item.id))
  for (const item of items) {
    if (item.boxId && !boxIds.has(item.boxId)) delete item.boxId
  }
  const ids = new Set(items.map((item) => item.id))
  const edges = Array.isArray(value.edges)
    ? value.edges.filter((edge) => isEdge(edge) && ids.has(edge.from) && ids.has(edge.to))
    : []
  const noteIds = new Set(items.filter((item) => item.kind === 'note').map((item) => item.id))
  const pins = Array.isArray(value.pins) ? value.pins.filter((id) => noteIds.has(id)) : []
  const background = BACKGROUNDS.includes(value.background as Background)
    ? (value.background as Background)
    : 'paper'
  const board: Board = {
    format: BOARD_FORMAT,
    version: BOARD_VERSION,
    background,
    items,
    edges,
    pins: [...new Set(pins)]
  }
  if (typeof value.title === 'string' && value.title.trim()) board.title = value.title
  return { board, warning }
}

export function serializeBoard(board: Board): string {
  const version = board.items.some((item) => item.kind === 'box') ? BOARD_VERSION : 1
  return `${JSON.stringify({ ...board, version }, null, 2)}\n`
}

function isWorktreeRef(value: unknown): value is WorktreeRef {
  const ref = value as WorktreeRef
  return (
    !!ref &&
    typeof ref.name === 'string' &&
    typeof ref.branch === 'string' &&
    (ref.source === 'fixture' || ref.source === 'orca' || ref.source === 'manual')
  )
}

function isItem(value: unknown): value is Item {
  const item = value as Item
  return (
    !!item &&
    typeof item.id === 'string' &&
    (item.kind === 'note' || item.kind === 'worktree' || item.kind === 'box') &&
    [item.x, item.y, item.w, item.h].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    (item.kind !== 'worktree' || isWorktreeRef(item.worktree))
  )
}

/** Keeps only known fields, so a stray field never round-trips into a shared file. */
function cleanItem(item: Item): Item {
  const clean: Item = { id: item.id, kind: item.kind, x: item.x, y: item.y, w: item.w, h: item.h }
  if (item.kind !== 'box' && typeof item.boxId === 'string' && item.boxId) clean.boxId = item.boxId
  if (item.kind === 'box') {
    clean.text = typeof item.text === 'string' && item.text.trim() ? item.text.trim() : ''
    clean.color = postItColor(item.color)?.hex ?? NOTE_COLORS.find((color) => color === item.color) ?? 'blue'
    clean.w = Math.max(MIN_BOX_SIZE.w, item.w)
    clean.h = Math.max(MIN_BOX_SIZE.h, item.h)
  } else if (item.kind === 'note') {
    clean.text = typeof item.text === 'string' ? item.text : ''
    clean.color = postItColor(item.color)?.hex ?? (typeof item.color === 'string' ? item.color : 'yellow')
  } else if (item.worktree) {
    const ref = item.worktree
    clean.worktree = { name: ref.name, branch: ref.branch, source: ref.source }
    if (typeof ref.workspaceId === 'string') clean.worktree.workspaceId = ref.workspaceId
    if (typeof ref.project === 'string') clean.worktree.project = ref.project
    if (typeof item.prUrl === 'string' && item.prUrl) clean.prUrl = item.prUrl
  }
  return clean
}

const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left']
function isEdge(value: unknown): value is Edge {
  const edge = value as Edge
  return (
    !!edge &&
    typeof edge.id === 'string' &&
    typeof edge.from === 'string' &&
    typeof edge.to === 'string' &&
    edge.from !== edge.to &&
    SIDES.includes(edge.fromSide) &&
    SIDES.includes(edge.toSide) &&
    (edge.kind === 'blocks' || edge.kind === 'refs')
  )
}

export function newId(prefix: string, taken: Iterable<string>, editId?: string): string {
  const used = new Set(taken)
  if (editId && !used.has(`${prefix}-${editId}`)) return `${prefix}-${editId}`
  for (let n = 1; ; n += 1) {
    const id = `${prefix}-${n}`
    if (!used.has(id)) return id
  }
}

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'

/**
 * A note id that two writers (the editor and an agent's CLI call) can create at the same time
 * without colliding: `note-` plus 10 random base-36 characters (~51 bits). Ids already in a file,
 * such as `note-1`, are never renamed.
 */
export function newNoteId(taken: Iterable<string>, random: (bytes: Uint8Array) => Uint8Array = fillRandom): string {
  const used = new Set(taken)
  for (;;) {
    const bytes = random(new Uint8Array(10))
    let id = 'note-'
    for (const byte of bytes) id += ID_ALPHABET[byte % ID_ALPHABET.length]
    if (!used.has(id)) return id
  }
}

function fillRandom(bytes: Uint8Array): Uint8Array {
  const fresh = new Uint8Array(bytes.length)
  globalThis.crypto.getRandomValues(fresh)
  return fresh
}

type Bounds = Pick<Item, 'x' | 'y' | 'w' | 'h'>

export function containsCenter(box: Bounds, card: Bounds): boolean {
  const x = card.x + card.w / 2
  const y = card.y + card.h / 2
  return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h
}

function assignBox(items: Item[], card: Item): Item {
  if (card.kind === 'box') return card
  for (let i = items.length - 1; i >= 0; i--) {
    const box = items[i]
    if (box.kind === 'box' && containsCenter(box, card)) {
      return box.id === card.boxId ? card : { ...card, boxId: box.id }
    }
  }
  if (!card.boxId) return card
  const { boxId: _removed, ...loose } = card
  return loose
}

export function addBox(board: Board, rect: Bounds, editId?: string, title = ''): { board: Board; id: string } {
  const id = newId('box', board.items.map((item) => item.id), editId)
  const box: Item = { ...rect, id, kind: 'box', text: title, color: 'blue',
    w: Math.max(MIN_BOX_SIZE.w, rect.w), h: Math.max(MIN_BOX_SIZE.h, rect.h) }
  const items = board.items.map((item) =>
    item.kind !== 'box' && containsCenter(box, item) ? { ...item, boxId: id } : item)
  return { id, board: { ...board, items: [...items, box] } }
}

export function resizeBox(board: Board, id: string, width: number, height: number): Board {
  const original = board.items.find((item) => item.id === id && item.kind === 'box')
  if (!original) return board
  const box = { ...original, w: Math.max(MIN_BOX_SIZE.w, Math.round(width)), h: Math.max(MIN_BOX_SIZE.h, Math.round(height)) }
  const items = board.items.map((item) => item.id === id ? box : item)
  return { ...board, items: items.map((card) => {
    if (card.kind === 'box') return card
    const wasInside = containsCenter(original, card)
    const inside = containsCenter(box, card)
    if (wasInside === inside || (!inside && card.boxId !== id)) return card
    return assignBox(items, card)
  }) }
}

/** Adds a note centred on `center`. `pin: true` is the explicit "create and pin" choice. */
export function addNote(
  board: Board,
  center: { x: number; y: number },
  options: { pin?: boolean; color?: string; text?: string } = {}
): { board: Board; id: string } {
  const id = newNoteId(board.items.map((item) => item.id))
  const note: Item = {
    id,
    kind: 'note',
    x: Math.round(center.x - NOTE_SIZE.w / 2),
    y: Math.round(center.y - NOTE_SIZE.h / 2),
    ...NOTE_SIZE,
    text: options.text ?? '',
    color: options.color ?? 'yellow'
  }
  return {
    id,
    board: {
      ...board,
      items: [...board.items, assignBox(board.items, note)],
      pins: options.pin ? [id, ...board.pins] : board.pins
    }
  }
}

export function addWorktree(
  board: Board,
  center: { x: number; y: number },
  worktree: WorktreeRef
): { board: Board; id: string } {
  const id = newId('wt', board.items.map((item) => item.id))
  const card: Item = {
    id,
    kind: 'worktree',
    x: Math.round(center.x - WORKTREE_SIZE.w / 2),
    y: Math.round(center.y - WORKTREE_SIZE.h / 2),
    ...WORKTREE_SIZE,
    worktree: { ...worktree }
  }
  return { id, board: { ...board, items: [...board.items, assignBox(board.items, card)] } }
}

/** Points an existing card at another worktree; its position, PR link and lines stay. */
export function bindWorktree(board: Board, id: string, worktree: WorktreeRef): Board {
  return {
    ...board,
    items: board.items.map((item) =>
      item.id === id && item.kind === 'worktree' ? { ...item, worktree: { ...worktree } } : item
    )
  }
}

const GITHUB_PR = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/(\d+)\/?(?:[?#].*)?$/

/** Only existing GitHub pull request URLs are accepted; nothing is fetched. */
export function parsePrUrl(input: string): { url: string; number: number } | undefined {
  const url = input.trim()
  const match = GITHUB_PR.exec(url)
  return match ? { url, number: Number(match[1]) } : undefined
}

export function setPrUrl(board: Board, id: string, url: string | undefined): Board {
  return {
    ...board,
    items: board.items.map((item) => {
      if (item.id !== id || item.kind !== 'worktree') return item
      const next = { ...item }
      if (url) next.prUrl = url
      else delete next.prUrl
      return next
    })
  }
}

/**
 * The copy written by Export: card contents, notes, lines and pins stay, but workspace ids are
 * dropped because they belong to this machine (and may encode local paths). The recipient sees
 * those cards as "needs rebind". The board file itself keeps its ids.
 */
export function exportBoard(board: Board): Board {
  return {
    ...board,
    items: board.items.map((item) => {
      if (!item.worktree?.workspaceId) return item
      const { workspaceId: _local, ...worktree } = item.worktree
      return { ...item, worktree }
    })
  }
}

export type WorktreeStatus = 'example' | 'manual' | 'linked' | 'missing' | 'unchecked'

/**
 * How a card relates to this machine. `known` is the set of workspace ids Orca listed, or
 * undefined when the list could not be read (no worker access, browser client).
 */
export function worktreeStatus(item: Item, known: ReadonlySet<string> | undefined): WorktreeStatus {
  const ref = item.worktree
  if (!ref || ref.source === 'fixture') return 'example'
  if (ref.source === 'manual') return 'manual'
  if (!known) return 'unchecked'
  return ref.workspaceId && known.has(ref.workspaceId) ? 'linked' : 'missing'
}

export function moveItem(board: Board, id: string, x: number, y: number): Board {
  const target = board.items.find((item) => item.id === id)
  if (!target) return board
  const dx = Math.round(x) - target.x
  const dy = Math.round(y) - target.y
  return {
    ...board,
    items: board.items.map((item) => {
      if (item.id !== id && item.boxId !== id) return item
      const moved = { ...item, x: item.x + dx, y: item.y + dy }
      return target.kind === 'box' ? moved : assignBox(board.items, moved)
    })
  }
}

/** Moves an item to the top of the drawing order. */
export function bringToFront(board: Board, id: string): Board {
  const item = board.items.find((candidate) => candidate.id === id)
  if (!item || board.items[board.items.length - 1] === item) return board
  return { ...board, items: [...board.items.filter((candidate) => candidate !== item), item] }
}

export function setText(board: Board, id: string, text: string): Board {
  return { ...board, items: board.items.map((item) => (item.id === id ? { ...item, text } : item)) }
}

export function setNoteColor(board: Board, id: string, color: string): Board {
  return { ...board, items: board.items.map((item) => (item.id === id ? { ...item, color } : item)) }
}

/** Drops a note whose text was left empty, like Post-it discarding blank drafts. */
export function discardIfBlank(board: Board, id: string): Board {
  const item = board.items.find((candidate) => candidate.id === id)
  if (!item || item.kind !== 'note' || (item.text ?? '').trim()) return board
  return removeItem(board, id)
}

export function removeItem(board: Board, id: string): Board {
  return {
    ...board,
    items: board.items.filter((item) => item.id !== id).map((item) => {
      if (item.boxId !== id) return item
      const { boxId: _removed, ...loose } = item
      return loose
    }),
    edges: board.edges.filter((edge) => edge.from !== id && edge.to !== id),
    pins: board.pins.filter((pin) => pin !== id)
  }
}

export function connect(
  board: Board,
  from: { id: string; side: Side },
  to: { id: string; side: Side },
  kind: EdgeKind = 'blocks',
  editId?: string
): { board: Board; id?: string } {
  if (from.id === to.id) return { board }
  const ids = new Set(board.items.map((item) => item.id))
  if (!ids.has(from.id) || !ids.has(to.id)) return { board }
  const existing = board.edges.find((edge) => edge.from === from.id && edge.to === to.id)
  if (existing) return { board, id: existing.id }
  const id = newId('edge', board.edges.map((edge) => edge.id), editId)
  const edge: Edge = { id, from: from.id, to: to.id, fromSide: from.side, toSide: to.side, kind }
  return { id, board: { ...board, edges: [...board.edges, edge] } }
}

export function setEdgeKind(board: Board, id: string, kind: EdgeKind): Board {
  return { ...board, edges: board.edges.map((edge) => (edge.id === id ? { ...edge, kind } : edge)) }
}

export function removeEdge(board: Board, id: string): Board {
  return { ...board, edges: board.edges.filter((edge) => edge.id !== id) }
}

export function togglePin(board: Board, id: string): Board {
  const note = board.items.find((item) => item.id === id && item.kind === 'note')
  if (!note) return board
  const pins = board.pins.includes(id) ? board.pins.filter((pin) => pin !== id) : [id, ...board.pins]
  return { ...board, pins }
}

export function setBackground(board: Board, background: Background): Board {
  return { ...board, background }
}

/** A note whose text both sides changed differently. The merged board keeps `outside` (the write
 *  that already reached the file, usually an agent that was told it succeeded); `mine` is the
 *  local draft the editor must keep recoverable. */
export type TextConflict = { id: string; base: string; outside: string; mine: string }

export type MergeResult = { board: Board; conflicts: TextConflict[] }

const ITEM_FIELDS: readonly (readonly (keyof Item)[])[] = [
  ['x', 'y', 'w', 'h', 'boxId'],
  ['text'],
  ['color'],
  ['worktree'],
  ['prUrl']
]

const pick = (item: Item | undefined, keys: readonly (keyof Item)[]) =>
  JSON.stringify(item ? keys.map((key) => item[key] ?? null) : null)

/** Field-level three-way merge of one item that exists in base, outside and mine. */
function mergeItem(base: Item, outside: Item, mine: Item, conflicts: TextConflict[]): Item {
  const merged: Item = { ...outside }
  for (const keys of ITEM_FIELDS) {
    const b = pick(base, keys)
    const o = pick(outside, keys)
    const m = pick(mine, keys)
    if (m === b || m === o) continue // only outside changed, or both made the same change
    if (o !== b && keys[0] === 'text') {
      conflicts.push({ id: base.id, base: base.text ?? '', outside: outside.text ?? '', mine: mine.text ?? '' })
      continue // both changed the text differently: the file keeps outside, mine is reported
    }
    for (const key of keys) {
      if (mine[key] === undefined) delete merged[key]
      else (merged as Record<string, unknown>)[key] = mine[key]
    }
  }
  return merged
}

/**
 * Three-way merge used when the file changes outside the editor (an agent's CLI or PawMCP call, a
 * Git pull) while the editor holds its own changes.
 * - Items merge field by field: position, text, color, worktree and PR link separately, so a moved
 *   note keeps an agent's new text. Text changed differently on both sides keeps outside and is
 *   returned in `conflicts` with both versions.
 * - Items added on both sides are all kept. If both sides created the same old-style id with
 *   different content, mine is given a fresh id (its lines and pin follow it).
 * - An item deleted on one side stays deleted, unless the other side changed it: a change wins
 *   over a deletion so reported work is not lost.
 * - Pins merge per note: each side's pins and unpins are applied.
 * - Edges merge as whole objects, last writer wins.
 */
export function mergeBoardsDetailed(base: Board, outside: Board, mine: Board): MergeResult {
  const conflicts: TextConflict[] = []
  const baseItems = new Map(base.items.map((item) => [item.id, item]))
  const outsideItems = new Map(outside.items.map((item) => [item.id, item]))
  const mineItems = new Map(mine.items.map((item) => [item.id, item]))
  const changed = (a: Item | undefined, b: Item | undefined) => JSON.stringify(a) !== JSON.stringify(b)

  // Same new id created on both sides with different content: rename mine before merging.
  const renamed = new Map<string, string>()
  const taken = new Set([...outsideItems.keys(), ...mineItems.keys(), ...baseItems.keys()])
  for (const [id, item] of mineItems) {
    const other = outsideItems.get(id)
    if (!baseItems.has(id) && other && changed(other, item)) {
      const fresh = item.kind === 'note' ? newNoteId(taken) : newId(item.kind === 'worktree' ? 'wt' : 'box', taken)
      taken.add(fresh)
      renamed.set(id, fresh)
    }
  }
  const mineList = mine.items.map((item) => ({ ...item, id: renamed.get(item.id) ?? item.id,
    ...(item.boxId && { boxId: renamed.get(item.boxId) ?? item.boxId })
  }))
  const mineEdges = mine.edges.map((edge) => ({
    ...edge,
    from: renamed.get(edge.from) ?? edge.from,
    to: renamed.get(edge.to) ?? edge.to
  }))
  const minePins = mine.pins.map((id) => renamed.get(id) ?? id)
  const mineById = new Map(mineList.map((item) => [item.id, item]))

  const items: Item[] = []
  const sharedOrder = (list: Item[]) => list.map(item => item.id)
    .filter(id => baseItems.has(id) && outsideItems.has(id) && mineById.has(id))
  const reordered = JSON.stringify(sharedOrder(mineList)) !== JSON.stringify(sharedOrder(base.items))
  const layers = reordered ? [...mineList, ...outside.items] : [...outside.items, ...mineList]
  const order = new Set(layers.map(item => item.id))
  for (const id of order) {
    const b = baseItems.get(id)
    const o = outsideItems.get(id)
    const m = mineById.get(id)
    if (!b) {
      const item = o ?? m
      if (item) items.push(item)
    } else if (o && m) {
      items.push(mergeItem(b, o, m, conflicts))
    } else if (o && changed(o, b)) {
      items.push(o) // mine deleted it, outside changed it: keep outside's work
    } else if (m && changed(m, b)) {
      items.push(m)
    }
  }

  const mergeEdges = (b: Edge[], o: Edge[], m: Edge[]): Edge[] => {
    const baseById = new Map(b.map((x) => [x.id, JSON.stringify(x)]))
    const outsideById = new Map(o.map((x) => [x.id, x]))
    const mineEdgeById = new Map(m.map((x) => [x.id, x]))
    const result: Edge[] = []
    for (const id of new Set([...o.map((x) => x.id), ...m.map((x) => x.id)])) {
      const o1 = outsideById.get(id)
      const m1 = mineEdgeById.get(id)
      if (baseById.has(id) && (!o1 || !m1)) continue
      const mineChanged = m1 && JSON.stringify(m1) !== baseById.get(id)
      const chosen = mineChanged ? m1 : (o1 ?? m1)
      if (chosen) result.push(chosen)
    }
    return result
  }

  const basePins = new Set(base.pins)
  const outsidePins = new Set(outside.pins)
  const minePinSet = new Set(minePins)
  const outsideAdded = outside.pins.filter((id) => !basePins.has(id) && !minePinSet.has(id))
  const pins = [
    ...outsideAdded,
    ...minePins.filter((id) => !(basePins.has(id) && !outsidePins.has(id)))
  ]

  const board = parseBoard(
    JSON.stringify({
      version: BOARD_VERSION,
      title: mine.title !== base.title ? mine.title : outside.title,
      background: mine.background !== base.background ? mine.background : outside.background,
      items,
      edges: mergeEdges(base.edges, outside.edges, mineEdges),
      pins
    })
  )
  return { board, conflicts }
}

/** The merge Orca's document session calls; conflicts keep outside's text in the file. */
export function mergeBoards(base: Board, outside: Board, mine: Board): Board {
  return mergeBoardsDetailed(base, outside, mine).board
}

/**
 * Undo and redo for one local edit that went from `from` to `to`, applied to the board as it is
 * now. If nothing else changed the board since, this is exactly `to`. Otherwise only the fields
 * that edit touched are reverted, so text an agent wrote in the meantime stays.
 */
export function revertEdit(current: Board, from: Board, to: Board): Board {
  if (serializeBoard(current) === serializeBoard(from)) return to
  return mergeBoards(from, current, to)
}
