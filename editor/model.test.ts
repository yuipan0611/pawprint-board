import { assert, test } from 'orca/testing'
import * as M from './model'

const example = `{"format":"pawprint-board","version":1,"background":"dark","items":[
  {"id":"wt-1","kind":"worktree","x":0,"y":0,"w":260,"h":112,"worktree":{"name":"a","branch":"feat/a","source":"orca","workspaceId":"ws-a"},"prUrl":"https://github.com/o/r/pull/7"},
  {"id":"note-1","kind":"note","x":400,"y":0,"w":200,"h":140,"text":"hi","color":"green"}],
  "edges":[{"id":"edge-1","from":"note-1","to":"wt-1","fromSide":"left","toSide":"right","kind":"refs"}],
  "pins":["note-1"]}`

test('parse and serialize round-trip keeps every saved field', () => {
  const board = M.parseBoard(example)
  assert.equal(board.background, 'dark')
  assert.equal(board.items.length, 2)
  assert.equal(board.items[0].prUrl, 'https://github.com/o/r/pull/7')
  assert.deepEqual(board.pins, ['note-1'])
  const again = M.parseBoard(M.serializeBoard(board))
  assert.deepEqual(again, board)
  assert.match(M.serializeBoard(board), /"format": "pawprint-board"/)
})

test('broken input falls back instead of throwing, and drops dangling edges and pins', () => {
  assert.deepEqual(M.parseBoard(''), M.emptyBoard())
  const broken = M.parseBoardWithWarning('{not json')
  assert.deepEqual(broken.board, M.emptyBoard())
  assert.ok(broken.warning)
  const dangling = M.parseBoard(
    '{"items":[{"id":"n","kind":"note","x":0,"y":0,"w":1,"h":1}],"edges":[{"id":"e","from":"n","to":"gone","fromSide":"top","toSide":"top","kind":"blocks"}],"pins":["gone","n","n"]}'
  )
  assert.equal(dangling.edges.length, 0)
  assert.deepEqual(dangling.pins, ['n'])
})

test('a newer format version is read with a warning', () => {
  const result = M.parseBoardWithWarning('{"version":2,"items":[]}')
  assert.match(result.warning ?? '', /newer/)
})

test('unknown fields and local paths are not carried into the file', () => {
  const board = M.parseBoard(
    '{"items":[{"id":"w","kind":"worktree","x":0,"y":0,"w":1,"h":1,"secret":1,"worktree":{"name":"a","branch":"b","source":"orca","path":"/Users/me/repo"}}]}'
  )
  const text = M.serializeBoard(board)
  assert.ok(!text.includes('secret'))
  assert.ok(!text.includes('/Users/me'))
})

test('create and pin puts the new note at the top of the pins without moving it', () => {
  let board = M.parseBoard(example)
  const created = M.addNote(board, { x: 100, y: 100 }, { pin: true, text: 'new' })
  board = created.board
  assert.equal(board.pins[0], created.id)
  const note = board.items.find((item) => item.id === created.id)
  assert.deepEqual([note?.x, note?.y], [0, 30])
  board = M.togglePin(board, created.id)
  assert.ok(!board.pins.includes(created.id))
  assert.ok(board.items.some((item) => item.id === created.id), 'unpinning keeps the note')
})

test('pins only accept notes', () => {
  const board = M.parseBoard(example)
  assert.deepEqual(M.togglePin(board, 'wt-1').pins, board.pins)
})

test('a blank note is discarded when editing ends; a written one stays', () => {
  const created = M.addNote(M.emptyBoard(), { x: 0, y: 0 })
  assert.equal(M.discardIfBlank(created.board, created.id).items.length, 0)
  const written = M.setText(created.board, created.id, 'keep me')
  assert.equal(M.discardIfBlank(written, created.id).items.length, 1)
})

test('connect makes one directional edge, refuses self links and duplicates', () => {
  const board = M.parseBoard(example)
  const linked = M.connect(board, { id: 'wt-1', side: 'right' }, { id: 'note-1', side: 'left' })
  assert.ok(linked.id)
  const edge = linked.board.edges.find((candidate) => candidate.id === linked.id)
  assert.deepEqual([edge?.from, edge?.to, edge?.kind], ['wt-1', 'note-1', 'blocks'])
  assert.equal(M.connect(board, { id: 'wt-1', side: 'top' }, { id: 'wt-1', side: 'left' }).board, board)
  const twice = M.connect(linked.board, { id: 'wt-1', side: 'top' }, { id: 'note-1', side: 'top' })
  assert.equal(twice.board.edges.length, linked.board.edges.length)
  assert.equal(M.setEdgeKind(linked.board, linked.id as string, 'refs').edges.at(-1)?.kind, 'refs')
})

test('removing an item removes its edges and pin', () => {
  const board = M.removeItem(M.parseBoard(example), 'note-1')
  assert.equal(board.edges.length, 0)
  assert.equal(board.pins.length, 0)
})

test('PR links accept existing GitHub pull request URLs only', () => {
  assert.deepEqual(M.parsePrUrl(' https://github.com/acme/app/pull/24 '), { url: 'https://github.com/acme/app/pull/24', number: 24 })
  assert.equal(M.parsePrUrl('https://github.com/acme/app/issues/24'), undefined)
  assert.equal(M.parsePrUrl('http://github.com/acme/app/pull/24'), undefined)
  assert.equal(M.parsePrUrl('javascript:alert(1)'), undefined)
  const board = M.setPrUrl(M.parseBoard(example), 'wt-1', undefined)
  assert.equal(board.items[0].prUrl, undefined)
})

test('a shared board keeps cards, notes and lines when its worktrees are not on this machine', () => {
  const board = M.parseBoard(example)
  const card = board.items[0]
  assert.equal(M.worktreeStatus(card, new Set(['ws-a'])), 'linked')
  assert.equal(M.worktreeStatus(card, new Set(['other'])), 'missing')
  assert.equal(M.worktreeStatus(card, undefined), 'unchecked')
  const rebound = M.bindWorktree(board, 'wt-1', { name: 'a2', branch: 'feat/a', source: 'orca', workspaceId: 'ws-b' })
  assert.equal(rebound.items[0].worktree?.workspaceId, 'ws-b')
  assert.equal(rebound.items[0].prUrl, card.prUrl)
  assert.deepEqual(rebound.edges, board.edges)
})

test('the shipped example board parses with two example cards and one pinned note', async () => {
  // @ts-ignore -- Node builtin; the plugin typings carry no Node types
  const { readFile } = await import('node:fs/promises')
  const text = await readFile(new URL('../fixtures/example.worktree-board.json', import.meta.url), 'utf8')
  const board = M.parseBoard(text)
  const cards = board.items.filter((item) => item.kind === 'worktree')
  assert.equal(cards.length, 2)
  assert.ok(cards.every((card) => M.worktreeStatus(card, new Set()) === 'example'))
  assert.equal(board.items.filter((item) => item.kind === 'note').length, 1)
  assert.equal(board.edges.length, 2)
  assert.deepEqual(board.pins, ['note-1'])
})

test('merge keeps an outside edit and mine on different items', () => {
  const base = M.parseBoard(example)
  const outside = M.setText(base, 'note-1', 'agent wrote this')
  const mine = M.moveItem(base, 'wt-1', 50, 60)
  const merged = M.mergeBoards(base, outside, mine)
  assert.equal(merged.items.find((item) => item.id === 'note-1')?.text, 'agent wrote this')
  assert.deepEqual([merged.items[0].x, merged.items[0].y], [50, 60])
})

test('an exported copy drops machine-local workspace ids and keeps everything else', () => {
  const board = M.parseBoard(example)
  const exported = M.parseBoard(M.serializeBoard(M.exportBoard(board)))
  assert.ok(!M.serializeBoard(exported).includes('ws-a'))
  assert.equal(exported.items[0].worktree?.name, 'a')
  assert.equal(exported.items[0].prUrl, board.items[0].prUrl)
  assert.deepEqual(exported.edges, board.edges)
  assert.deepEqual(exported.pins, board.pins)
  assert.equal(M.worktreeStatus(exported.items[0], new Set(['ws-a'])), 'missing', 'recipient must rebind')
  assert.equal(board.items[0].worktree?.workspaceId, 'ws-a', 'the open board keeps its binding')
})
