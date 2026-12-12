// D05/D06: the pawprint CLI run as real OS processes against a copy of the example board.
// Run: node --test test/cli.test.ts   (Node 22.18+)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const CLI = new URL('../cli/pawprint.ts', import.meta.url).pathname
const FIXTURE = new URL('../fixtures/example.worktree-board.json', import.meta.url).pathname

type Run = { code: number | null; signal: NodeJS.Signals | null; json: any; stderr: string }

function pawprint(args: string[], env: Record<string, string> = {}): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], { env: { ...process.env, ...env } })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => (out += chunk))
    child.stderr.on('data', (chunk) => (err += chunk))
    child.on('close', (code, signal) => {
      let json: any
      try {
        json = out.trim() ? JSON.parse(out) : undefined
      } catch {
        json = undefined
      }
      resolve({ code, signal, json, stderr: err })
    })
  })
}

function copyBoard(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pawprint-cli-'))
  const board = join(dir, 'example.worktree-board.json')
  copyFileSync(FIXTURE, board)
  return board
}
const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))

test('append then search from another process; other cards, lines and pins stay', async () => {
  const board = copyBoard()
  const before = read(board)
  const appended = await pawprint(['append', '--board', board, '--id', 'note-1', '--text', 'API tests passed', '--json'])
  assert.equal(appended.code, 0, appended.stderr)
  assert.equal(appended.json.ok, true)
  const found = await pawprint(['search', '--board', board, '--query', 'API tests passed', '--json'])
  assert.equal(found.code, 0)
  assert.deepEqual(found.json.result.memos.map((memo: { id: string }) => memo.id), ['note-1'])
  const after = read(board)
  const note = after.items.find((item: { id: string }) => item.id === 'note-1')
  assert.equal(note.text.split('\n').filter((line: string) => line === 'API tests passed').length, 1)
  assert.deepEqual(after.edges, before.edges)
  assert.deepEqual(after.pins, before.pins)
  assert.deepEqual(
    after.items.filter((item: { id: string }) => item.id !== 'note-1'),
    before.items.filter((item: { id: string }) => item.id !== 'note-1')
  )
})

test('four processes appending to the same memo at once each land exactly once', async () => {
  const board = copyBoard()
  const lines = ['agent-a done', 'agent-b done', 'agent-c done', 'agent-d done']
  const runs = await Promise.all(lines.map((line) => pawprint(['append', '--board', board, '--id', 'note-1', '--text', line, '--json'])))
  for (const run of runs) assert.equal(run.code, 0, run.stderr)
  const text: string = read(board).items.find((item: { id: string }) => item.id === 'note-1').text
  for (const line of lines) assert.equal(text.split('\n').filter((candidate) => candidate === line).length, 1, line)
  assert.ok(!existsSync(`${board}.lock`), 'the lock is released')
})

test('a stale text version is a conflict and leaves the file untouched', async () => {
  const board = copyBoard()
  const found = await pawprint(['search', '--board', board, '--query', '', '--json'])
  const version = found.json.result.memos[0].textVersion
  await pawprint(['append', '--board', board, '--id', 'note-1', '--text', 'changed meanwhile'])
  const before = hash(board)
  const stale = await pawprint(['set-text', '--board', board, '--id', 'note-1', '--text', 'agent-version', '--expect-version', version, '--json'])
  assert.equal(stale.code, 4)
  assert.equal(stale.json.error.code, 'conflict')
  assert.match(stale.json.error.current.text, /changed meanwhile/)
  assert.equal(hash(board), before)
  const fresh = await pawprint(['set-text', '--board', board, '--id', 'note-1', '--text', 'agent-version', '--expect-version', stale.json.error.current.textVersion, '--json'])
  assert.equal(fresh.code, 0)
  assert.equal(fresh.json.result.memo.text, 'agent-version')
})

test('editing a boxed memo from the CLI preserves membership, box colors and links', async () => {
  const board = copyBoard()
  copyFileSync(new URL('../fixtures/card-boxes.worktree-board.json', import.meta.url), board)
  const before = read(board)
  const changed = await pawprint(['append', '--board', board, '--id', 'note-3', '--text', 'updated', '--json'])
  assert.equal(changed.code, 0, changed.stderr)
  const after = read(board)
  assert.equal(after.version, 3)
  const edited = after.items.find((item: { id: string }) => item.id === 'note-3')
  assert.match(edited.text, /updated/)
  edited.text = before.items.find((item: { id: string }) => item.id === 'note-3').text
  assert.deepEqual(after, before)
})

for (const [name, content] of [
  ['broken JSON', '{"format":"pawprint-board",'],
  ['a newer version', JSON.stringify({ format: 'pawprint-board', version: 2, background: 'paper', items: [], edges: [], pins: [] })],
  ['another format', JSON.stringify({ format: 'kanban', version: 1 })],
  ['fields this version would drop', JSON.stringify({ ...JSON.parse(readFileSync(FIXTURE, 'utf8')), owner: 'someone' })],
  ['a dangling pin', JSON.stringify({ ...JSON.parse(readFileSync(FIXTURE, 'utf8')), pins: ['note-1', 'gone'] })]
] as const) {
  test(`refuses to write ${name}; the file hash stays the same`, async () => {
    const board = copyBoard()
    writeFileSync(board, content)
    const before = hash(board)
    const run = await pawprint(['append', '--board', board, '--id', 'note-1', '--text', 'x', '--json'])
    assert.equal(run.code, 5, run.stderr)
    assert.equal(run.json.error.code, 'refused')
    assert.equal(hash(board), before)
  })
}

test('pinning twice is idempotent and the second call does not write', async () => {
  const board = copyBoard()
  const off = await pawprint(['pin', '--board', board, '--id', 'note-1', '--off', '--json'])
  assert.equal(off.json.changed, true)
  const before = hash(board)
  const again = await pawprint(['pin', '--board', board, '--id', 'note-1', '--off', '--json'])
  assert.equal(again.code, 0)
  assert.equal(again.json.changed, false)
  assert.equal(again.json.result.memo.pinned, false)
  assert.equal(hash(board), before)
})

test('only memos can be edited, and unknown ids are reported', async () => {
  const board = copyBoard()
  const before = hash(board)
  assert.equal((await pawprint(['append', '--board', board, '--id', 'wt-1', '--text', 'x', '--json'])).code, 3)
  assert.equal((await pawprint(['append', '--board', board, '--id', 'nope', '--text', 'x', '--json'])).code, 3)
  assert.equal((await pawprint(['append', '--board', board, '--id', 'note-1', '--json'])).code, 2)
  assert.equal((await pawprint(['pin', '--board', board, '--id', 'note-1', '--json'])).code, 2, 'pin needs --on or --off')
  assert.equal(hash(board), before)
})

test('add places a new memo with a random id beside the existing items', async () => {
  const board = copyBoard()
  const run = await pawprint(['add', '--board', board, '--text', 'new memo', '--color', 'green', '--pin', '--json'])
  assert.equal(run.code, 0, run.stderr)
  const memo = run.json.result.memo
  assert.match(memo.id, /^note-[0-9a-z]{10}$/)
  assert.equal(memo.pinned, true)
  const items = read(board).items
  const others = items.filter((item: { id: string }) => item.id !== memo.id)
  assert.ok(others.every((item: { x: number; w: number }) => item.x + item.w <= memo.x), 'placed to the right of everything')
  assert.equal((await pawprint(['add', '--board', board, '--text', 'x', '--color', 'orange', '--json'])).code, 2)
})

test('a write killed before the rename leaves the old file whole, and the next write works', async () => {
  const board = copyBoard()
  const before = readFileSync(board, 'utf8')
  const killed = await pawprint(['append', '--board', board, '--id', 'note-1', '--text', 'never lands'], {
    PAWPRINT_TEST_CRASH_BEFORE_RENAME: '1'
  })
  assert.equal(killed.signal, 'SIGKILL')
  assert.equal(readFileSync(board, 'utf8'), before, 'old file intact')
  assert.ok(existsSync(`${board}.lock`), 'the dead writer left its lock behind')
  const next = await pawprint(['append', '--board', board, '--id', 'note-1', '--text', 'lands', '--json'])
  assert.equal(next.code, 0, next.stderr)
  const text: string = read(board).items.find((item: { id: string }) => item.id === 'note-1').text
  assert.ok(text.endsWith('\nlands'))
  assert.ok(!text.includes('never lands'))
  const leftovers = readdirSync(join(board, '..')).filter((name) => name.endsWith('.tmp'))
  assert.equal(leftovers.length, 1, 'the orphaned temp file is ignored, not read')
})

test('a lock held by a live writer makes a second writer report busy without writing', async () => {
  const board = copyBoard()
  writeFileSync(`${board}.lock`, JSON.stringify({ pid: process.pid, at: Date.now(), token: 'held' }))
  const before = hash(board)
  const run = await pawprint(['append', '--board', board, '--id', 'note-1', '--text', 'x', '--json'], { PAWPRINT_LOCK_TIMEOUT_MS: '300' })
  assert.equal(run.code, 7)
  assert.equal(run.json.error.code, 'busy')
  assert.equal(hash(board), before)
})

test('a write through a symlink updates the board it points to and keeps the link', async () => {
  const board = copyBoard()
  const link = join(dirname(board), 'alias.worktree-board.json')
  symlinkSync(board, link)
  const run = await pawprint(['append', '--board', link, '--id', 'note-1', '--text', 'through the link', '--json'])
  assert.equal(run.code, 0, run.stderr)
  assert.equal(run.json.board, realpathSync(board))
  assert.ok(lstatSync(link).isSymbolicLink())
  assert.match(read(board).items.find((item: { id: string }) => item.id === 'note-1').text, /through the link$/)
})

test('several writers meeting one stale lock each land exactly once and leave no lock behind', async () => {
  const board = copyBoard()
  writeFileSync(`${board}.lock`, JSON.stringify({ pid: 2 ** 22 + 12345, at: Date.now(), token: 'dead' }))
  const runs = await Promise.all(
    ['s1', 's2', 's3', 's4'].map((text) => pawprint(['append', '--board', board, '--id', 'note-1', '--text', text, '--json']))
  )
  for (const run of runs) assert.equal(run.code, 0, run.stderr)
  const lines = read(board).items.find((item: { id: string }) => item.id === 'note-1').text.split('\n')
  for (const text of ['s1', 's2', 's3', 's4']) assert.equal(lines.filter((line: string) => line === text).length, 1)
  assert.equal(existsSync(`${board}.lock`), false)
  assert.equal(existsSync(`${board}.lock.break`), false)
})

test('a breaker left by a writer that died while breaking is cleared once old', async () => {
  const board = copyBoard()
  writeFileSync(`${board}.lock`, JSON.stringify({ pid: 2 ** 22 + 12345, at: Date.now(), token: 'dead' }))
  writeFileSync(`${board}.lock.break`, '')
  const old = new Date(Date.now() - 60_000)
  utimesSync(`${board}.lock.break`, old, old)
  const run = await pawprint(['append', '--board', board, '--id', 'note-1', '--text', 'after the breaker', '--json'])
  assert.equal(run.code, 0, run.stderr)
  assert.equal(existsSync(`${board}.lock.break`), false)
})
