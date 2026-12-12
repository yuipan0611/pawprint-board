// The write layer shared by the `pawprint` CLI and PawMCP: strict reading, one writer per board
// (a lock file next to it), and an atomic replace. See docs/specs/pawprint-memo-operations.md.
import {
  closeSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync
} from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import * as M from '../editor/model.ts'

export type ErrorCode = 'usage' | 'not_found' | 'conflict' | 'refused' | 'not_allowed' | 'busy'

export const EXIT_CODES: Record<ErrorCode, number> = {
  usage: 2,
  not_found: 3,
  conflict: 4,
  refused: 5,
  not_allowed: 6,
  busy: 7
}

export class OpError extends Error {
  code: ErrorCode
  details?: Record<string, unknown>
  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message)
    this.code = code
    this.details = details
  }
}

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

export type LoadedBoard = { text: string; hash: string; board: M.Board }

/**
 * Reads a board and refuses anything this version could not write back faithfully: broken JSON,
 * another format, a newer version, or fields and links that parseBoard would drop.
 */
export function readBoardStrict(path: string): LoadedBoard {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new OpError('not_found', `No board file at ${path}`)
    throw error
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new OpError('refused', 'The board file is not valid JSON; open it in Pawprint Board first.')
  }
  const value = (raw && typeof raw === 'object' ? raw : {}) as { format?: unknown; version?: unknown }
  if (value.format !== M.BOARD_FORMAT) throw new OpError('refused', 'The file is not a Pawprint Board (format must be "pawprint-board").')
  if (typeof value.version === 'number' && value.version > M.BOARD_VERSION) {
    throw new OpError('refused', `The board was saved by a newer Pawprint Board (format v${value.version}).`)
  }
  if (value.version !== 1 && value.version !== M.BOARD_VERSION) throw new OpError('refused', `Unsupported board version ${String(value.version)}.`)
  const board = M.parseBoard(text)
  if (!isDeepStrictEqual(raw, JSON.parse(M.serializeBoard(board)))) {
    throw new OpError('refused', 'The board has fields or links this version cannot keep; open and save it in Pawprint Board first.')
  }
  return { text, hash: sha256(text), board }
}

// ---- lock ---------------------------------------------------------------------------------------

const STALE_AFTER_MS = 30_000
const sleeper = new Int32Array(new SharedArrayBuffer(4))
const sleep = (ms: number) => Atomics.wait(sleeper, 0, 0, ms)

function lockIsStale(lockPath: string): boolean {
  try {
    const info = JSON.parse(readFileSync(lockPath, 'utf8')) as { pid?: number; at?: number }
    if (typeof info.at === 'number' && Date.now() - info.at > STALE_AFTER_MS) return true
    if (typeof info.pid === 'number') {
      try {
        process.kill(info.pid, 0)
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'ESRCH'
      }
    }
    return false
  } catch {
    // Unreadable or half-written lock: only stale once it is old.
    try {
      return Date.now() - statSync(lockPath).mtimeMs > STALE_AFTER_MS
    } catch {
      return false
    }
  }
}

/**
 * Removes a stale lock while holding `<board>.lock.break`, and only after checking again under it.
 * Two waiters that both saw the same stale lock would otherwise race: the second could remove the
 * fresh lock the first had just taken, and both would write. Returns false when another waiter is
 * breaking it right now.
 */
function breakStaleLock(lockPath: string): boolean {
  const breaker = `${lockPath}.break`
  try {
    closeSync(openSync(breaker, 'wx'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    // A breaker left by a writer that died while breaking: clear it once it is old.
    try {
      if (Date.now() - statSync(breaker).mtimeMs > STALE_AFTER_MS) unlinkSync(breaker)
    } catch {
      /* gone already */
    }
    return false
  }
  try {
    if (lockIsStale(lockPath)) unlinkSync(lockPath)
  } catch {
    /* gone already */
  } finally {
    try {
      unlinkSync(breaker)
    } catch {
      /* gone already */
    }
  }
  return true
}

/** Runs `fn` while holding `<board>.lock`. Other CLI or PawMCP writers of the same board wait. */
export function withBoardLock<T>(
  boardPath: string,
  fn: () => T,
  timeoutMs = Number(process.env.PAWPRINT_LOCK_TIMEOUT_MS) || 10_000
): T {
  const lockPath = `${boardPath}.lock`
  const token = randomBytes(8).toString('hex')
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try {
      const fd = openSync(lockPath, 'wx')
      writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now(), token }))
      closeSync(fd)
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      if (lockIsStale(lockPath) && breakStaleLock(lockPath)) continue
      if (Date.now() > deadline) throw new OpError('busy', 'Another writer is still holding the board lock.')
      sleep(15 + Math.floor(Math.random() * 20))
    }
  }
  try {
    return fn()
  } finally {
    try {
      const info = JSON.parse(readFileSync(lockPath, 'utf8')) as { token?: string }
      if (info.token === token) unlinkSync(lockPath)
    } catch {
      /* already gone */
    }
  }
}

// ---- atomic replace -----------------------------------------------------------------------------

/**
 * Writes `text` to a temporary file in the same folder, fsyncs it, and renames it over the board,
 * but only if the board still has `expectedHash`. Returns false when someone else changed it.
 */
export function replaceIfUnchanged(boardPath: string, text: string, expectedHash: string): boolean {
  const dir = dirname(boardPath)
  const temp = join(dir, `.${basename(boardPath)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
  const mode = statSync(boardPath).mode & 0o777
  const fd = openSync(temp, 'wx', mode)
  try {
    writeSync(fd, text)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  if (process.env.PAWPRINT_TEST_CRASH_BEFORE_RENAME === '1') process.kill(process.pid, 'SIGKILL')
  if (sha256(readFileSync(boardPath, 'utf8')) !== expectedHash) {
    unlinkSync(temp)
    return false
  }
  renameSync(temp, boardPath)
  try {
    const dirFd = openSync(dir, 'r')
    fsyncSync(dirFd)
    closeSync(dirFd)
  } catch {
    /* some platforms cannot fsync a folder; the rename itself is still atomic */
  }
  return true
}

export type Change<R> = { board?: M.Board; result: R }

/**
 * Read → apply → write under the lock. `apply` returns the next board, or no board when nothing
 * changes (then the file is not touched). Retries when another program changed the file between
 * reading and renaming.
 */
export function updateBoard<R>(boardPath: string, apply: (board: M.Board) => Change<R>): { result: R; changed: boolean } {
  return withBoardLock(boardPath, () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const loaded = readBoardStrict(boardPath)
      const change = apply(loaded.board)
      if (!change.board) return { result: change.result, changed: false }
      const text = M.serializeBoard(change.board)
      if (text === loaded.text) return { result: change.result, changed: false }
      if (replaceIfUnchanged(boardPath, text, loaded.hash)) return { result: change.result, changed: true }
    }
    throw new OpError('busy', 'The board kept changing while writing; try again.')
  })
}
