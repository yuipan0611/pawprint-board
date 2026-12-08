// One entry for both front ends: runs a memo operation on a board file and shapes the JSON reply.
import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { EXIT_CODES, OpError, readBoardStrict, updateBoard } from './board-file.ts'
import { applyOp, isReadOnly, type OpInput, type OpName } from './memo-ops.ts'

export type Reply =
  | { ok: true; op: OpName; board: string; changed: boolean; result: Record<string, unknown> }
  | { ok: false; op: string; board?: string; error: { code: string; message: string } & Record<string, unknown> }

/** The board's real path, so every alias (a symlink, `..`) locks and replaces the same file. */
function canonical(boardPath: string): string {
  const path = resolve(boardPath)
  try {
    return realpathSync(path)
  } catch {
    return path // missing: reading it reports not_found
  }
}

export function runOp(op: OpName, boardPath: string, input: OpInput): Reply {
  const board = canonical(boardPath)
  try {
    if (isReadOnly(op)) {
      const { result } = applyOp(op, readBoardStrict(board).board, input)
      return { ok: true, op, board, changed: false, result }
    }
    const { result, changed } = updateBoard(board, (current) => applyOp(op, current, input))
    return { ok: true, op, board, changed, result }
  } catch (error) {
    return failure(op, error, board)
  }
}

export function failure(op: string, error: unknown, board?: string): Reply {
  if (error instanceof OpError) {
    return { ok: false, op, board, error: { code: error.code, message: error.message, ...(error.details ?? {}) } }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { ok: false, op, board, error: { code: 'io', message } }
}

export function exitCode(reply: Reply): number {
  if (reply.ok) return 0
  return EXIT_CODES[reply.error.code as keyof typeof EXIT_CODES] ?? 1
}
