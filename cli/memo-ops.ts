// The five memo operations of docs/specs/pawprint-memo-operations.md, shared by the CLI and
// PawMCP. Each takes a board and returns the next board (or none) plus the JSON result.
import { OpError, sha256, type Change } from './board-file.ts'
import * as M from '../editor/model.ts'

export type Memo = {
  id: string
  text: string
  textVersion: string
  color: string
  pinned: boolean
  x: number
  y: number
  w: number
  h: number
}

export const OPS = ['search', 'add', 'append', 'set-text', 'pin'] as const
export type OpName = (typeof OPS)[number]

export const textVersion = (text: string) => sha256(text).slice(0, 16)

export function memoView(board: M.Board, item: M.Item): Memo {
  const text = item.text ?? ''
  return {
    id: item.id,
    text,
    textVersion: textVersion(text),
    color: item.color ?? 'yellow',
    pinned: board.pins.includes(item.id),
    x: item.x,
    y: item.y,
    w: item.w,
    h: item.h
  }
}

function findMemo(board: M.Board, id: unknown): M.Item {
  if (typeof id !== 'string' || !id) throw new OpError('usage', 'A memo id is required.')
  const item = board.items.find((candidate) => candidate.id === id)
  if (!item || item.kind !== 'note') throw new OpError('not_found', `No memo with id ${id} on this board.`)
  return item
}

function requireText(text: unknown): string {
  if (typeof text !== 'string' || !text.trim()) throw new OpError('usage', 'Text is required.')
  return text
}

/** Free spot to the right of everything on the board, top-aligned with it. */
function freeCenter(board: M.Board): { x: number; y: number } {
  if (!board.items.length) return { x: 0, y: 0 }
  const right = Math.max(...board.items.map((item) => item.x + item.w))
  const top = Math.min(...board.items.map((item) => item.y))
  return { x: right + 40 + M.NOTE_SIZE.w / 2, y: top + M.NOTE_SIZE.h / 2 }
}

export type OpInput = {
  query?: unknown
  id?: unknown
  text?: unknown
  color?: unknown
  pin?: unknown
  pinned?: unknown
  x?: unknown
  y?: unknown
  expectVersion?: unknown
}

export function isReadOnly(op: OpName) {
  return op === 'search'
}

export function applyOp(op: OpName, board: M.Board, input: OpInput): Change<Record<string, unknown>> {
  switch (op) {
    case 'search': {
      const query = typeof input.query === 'string' ? input.query.toLowerCase() : ''
      const memos = board.items
        .filter((item) => item.kind === 'note' && (item.text ?? '').toLowerCase().includes(query))
        .map((item) => memoView(board, item))
      return { result: { memos } }
    }
    case 'add': {
      const text = requireText(input.text)
      const color = input.color === undefined ? 'yellow' : input.color
      if (typeof color !== 'string' || !(M.NOTE_COLORS as readonly string[]).includes(color)) {
        throw new OpError('usage', `Color must be one of ${M.NOTE_COLORS.join(', ')}.`)
      }
      const hasX = input.x !== undefined
      const hasY = input.y !== undefined
      if (hasX !== hasY) throw new OpError('usage', 'Give both x and y, or neither.')
      if (hasX && !(Number.isFinite(Number(input.x)) && Number.isFinite(Number(input.y)))) {
        throw new OpError('usage', 'x and y must be numbers.')
      }
      const center = hasX ? { x: Number(input.x), y: Number(input.y) } : freeCenter(board)
      const created = M.addNote(board, center, { text, color, pin: input.pin === true })
      const item = created.board.items.find((candidate) => candidate.id === created.id) as M.Item
      return { board: created.board, result: { memo: memoView(created.board, item) } }
    }
    case 'append': {
      const line = requireText(input.text)
      const item = findMemo(board, input.id)
      const current = item.text ?? ''
      const text = !current ? line : current.endsWith('\n') ? current + line : `${current}\n${line}`
      const next = M.setText(board, item.id, text)
      return { board: next, result: { memo: memoView(next, { ...item, text }) } }
    }
    case 'set-text': {
      if (typeof input.text !== 'string') throw new OpError('usage', 'Text is required.')
      if (typeof input.expectVersion !== 'string' || !input.expectVersion) {
        throw new OpError('usage', 'expectVersion is required: read the memo first and pass its textVersion.')
      }
      const item = findMemo(board, input.id)
      if (textVersion(item.text ?? '') !== input.expectVersion) {
        throw new OpError('conflict', 'The memo text changed since it was read.', { current: memoView(board, item) })
      }
      const next = M.setText(board, item.id, input.text)
      return { board: next, result: { memo: memoView(next, { ...item, text: input.text }) } }
    }
    case 'pin': {
      if (typeof input.pinned !== 'boolean') throw new OpError('usage', 'Say explicitly whether the memo is pinned (on or off).')
      const item = findMemo(board, input.id)
      const isPinned = board.pins.includes(item.id)
      const next = isPinned === input.pinned ? undefined : M.togglePin(board, item.id)
      return { board: next, result: { memo: memoView(next ?? board, item) } }
    }
  }
}
