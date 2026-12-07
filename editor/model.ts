// Board document stored in a `.worktree-board.json` file. Pure functions only: no DOM, no Orca.
// Every update returns a new board so the editor can hand it to `doc.change` as-is.

export type Background = 'white' | 'paper' | 'dark'
export type Side = 'top' | 'right' | 'bottom' | 'left'
export type EdgeKind = 'blocks' | 'refs'

/** Display data for a worktree card. `source: 'fixture'` means it was not read from Orca. */
export type WorktreeRef = {
  name: string
  branch: string
  source: 'fixture' | 'orca'
  workspaceId?: string
}

export type Item = {
  id: string
  kind: 'note' | 'worktree'
  x: number
  y: number
  w: number
  h: number
  text?: string
  color?: string
  worktree?: WorktreeRef
}

export type Edge = { id: string; from: string; to: string; fromSide: Side; toSide: Side; kind: EdgeKind }

export type Board = {
  version: 1
  background: Background
  items: Item[]
  edges: Edge[]
  /** Note ids, newest pin first. Pinning is presentation only: it never moves or copies the note. */
  pins: string[]
}

export const BACKGROUNDS: readonly Background[] = ['white', 'paper', 'dark']
export const NOTE_SIZE = { w: 200, h: 140 }

export function emptyBoard(): Board {
  return { version: 1, background: 'paper', items: [], edges: [], pins: [] }
}

/** Reads any file text into a valid board; unknown or broken fields fall back instead of throwing. */
export function parseBoard(text: string): Board {
  let raw: unknown
  try {
    raw = text.trim() ? JSON.parse(text) : {}
  } catch {
    raw = {}
  }
  const value = (raw ?? {}) as Partial<Board>
  const items = Array.isArray(value.items) ? value.items.filter(isItem) : []
  const ids = new Set(items.map((item) => item.id))
  const edges = Array.isArray(value.edges)
    ? value.edges.filter((edge) => isEdge(edge) && ids.has(edge.from) && ids.has(edge.to))
    : []
  const noteIds = new Set(items.filter((item) => item.kind === 'note').map((item) => item.id))
  const pins = Array.isArray(value.pins) ? value.pins.filter((id) => noteIds.has(id)) : []
  const background = BACKGROUNDS.includes(value.background as Background)
    ? (value.background as Background)
    : 'paper'
  return { version: 1, background, items, edges, pins: [...new Set(pins)] }
}

export function serializeBoard(board: Board): string {
  return `${JSON.stringify(board, null, 2)}\n`
}

function isItem(value: unknown): value is Item {
  const item = value as Item
  return (
    !!item &&
    typeof item.id === 'string' &&
    (item.kind === 'note' || item.kind === 'worktree') &&
    [item.x, item.y, item.w, item.h].every((n) => typeof n === 'number' && Number.isFinite(n))
  )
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

export function newId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  for (let n = 1; ; n += 1) {
    const id = `${prefix}-${n}`
    if (!used.has(id)) return id
  }
}

/** Adds a note centred on `center`. `pin: true` is the explicit "新增並釘選" choice. */
export function addNote(
  board: Board,
  center: { x: number; y: number },
  options: { pin?: boolean; color?: string; text?: string } = {}
): { board: Board; id: string } {
  const id = newId('note', board.items.map((item) => item.id))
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
      items: [...board.items, note],
      pins: options.pin ? [id, ...board.pins] : board.pins
    }
  }
}

export function moveItem(board: Board, id: string, x: number, y: number): Board {
  return {
    ...board,
    items: board.items.map((item) =>
      item.id === id ? { ...item, x: Math.round(x), y: Math.round(y) } : item
    )
  }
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
    items: board.items.filter((item) => item.id !== id),
    edges: board.edges.filter((edge) => edge.from !== id && edge.to !== id),
    pins: board.pins.filter((pin) => pin !== id)
  }
}

export function connect(
  board: Board,
  from: { id: string; side: Side },
  to: { id: string; side: Side },
  kind: EdgeKind = 'blocks'
): { board: Board; id?: string } {
  if (from.id === to.id) return { board }
  const ids = new Set(board.items.map((item) => item.id))
  if (!ids.has(from.id) || !ids.has(to.id)) return { board }
  const id = newId('edge', board.edges.map((edge) => edge.id))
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

/** Last writer wins per item and per edge, keyed by id; a deletion on either side sticks. */
export function mergeBoards(base: Board, outside: Board, mine: Board): Board {
  const mergeList = <T extends { id: string }>(b: T[], o: T[], m: T[]): T[] => {
    const baseById = new Map(b.map((x) => [x.id, JSON.stringify(x)]))
    const outsideById = new Map(o.map((x) => [x.id, x]))
    const mineById = new Map(m.map((x) => [x.id, x]))
    const order = [...new Set([...o.map((x) => x.id), ...m.map((x) => x.id)])]
    const result: T[] = []
    for (const id of order) {
      const inBase = baseById.has(id)
      const o1 = outsideById.get(id)
      const m1 = mineById.get(id)
      if (inBase && (!o1 || !m1)) continue
      const mineChanged = m1 && JSON.stringify(m1) !== baseById.get(id)
      const pick = mineChanged ? m1 : (o1 ?? m1)
      if (pick) result.push(pick)
    }
    return result
  }
  const pins = mine.pins.join() !== base.pins.join() ? mine.pins : outside.pins
  return parseBoard(
    JSON.stringify({
      version: 1,
      background: mine.background !== base.background ? mine.background : outside.background,
      items: mergeList(base.items, outside.items, mine.items),
      edges: mergeList(base.edges, outside.edges, mine.edges),
      pins
    })
  )
}
