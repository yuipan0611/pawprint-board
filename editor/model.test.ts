import { assert, test } from 'orca/testing'
import * as M from './model'
import { POST_IT_COLORS } from './model'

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
  const result = M.parseBoardWithWarning(JSON.stringify({ version: M.BOARD_VERSION + 1, items: [] }))
  assert.match(result.warning ?? '', /newer/)
})

test('all Post-it paper colors survive export and reopen on both notes and boxes', () => {
  const box = M.addBox(M.parseBoard(example), { x: 350, y: -50, w: 350, h: 250 })
  for (const { hex } of POST_IT_COLORS) {
    let board = M.setNoteColor(box.board, box.id, hex)
    board = M.setNoteColor(board, 'note-1', hex)
    const reopened = M.parseBoard(M.serializeBoard(M.exportBoard(board)))
    assert.equal(reopened.items.find((item) => item.id === box.id)?.color, hex)
    assert.equal(reopened.items.find((item) => item.id === 'note-1')?.color, hex)
    assert.deepEqual(reopened.pins, box.board.pins)
  }
  assert.equal(M.parseBoard(example).items[1].color, 'green')
})

test('drawing boxes captures card centres, and a card dropped in an overlap joins the top box', () => {
  const base = M.parseBoard(example)
  const first = M.addBox(base, { x: 0, y: 0, w: 600, h: 230 })
  const second = M.addBox(first.board, { x: 110, y: 0, w: 140, h: 140 })
  assert.equal(second.board.items[0].boxId, second.id)
  assert.equal(second.board.items[1].boxId, first.id)
  const loose = M.moveItem(second.board, 'note-1', 850, 0)
  assert.equal(loose.items[1].boxId, undefined)
  const inside = M.moveItem(loose, 'note-1', 65, 0)
  assert.equal(inside.items[1].boxId, second.id)
  const shrunk = M.resizeBox(inside, second.id, 0, 0)
  assert.equal(shrunk.items.at(-1)?.w, M.MIN_BOX_SIZE.w)
  const expanded = M.resizeBox(shrunk, second.id, 650, 250)
  assert.equal(M.moveItem(expanded, 'note-1', 450, 0).items[1].boxId, second.id)
})

test('moving a box preserves relative positions; dissolving keeps its cards and their own edges', async () => {
  // @ts-ignore -- Node builtin used by the test runner
  const { readFile } = await import('node:fs/promises')
  const original = M.parseBoard(await readFile(new URL('../fixtures/card-boxes.worktree-board.json', import.meta.url), 'utf8'))
  const moved = M.moveItem(original, 'box-1', 80, 40)
  for (const item of original.items) {
    const next = moved.items.find((candidate) => candidate.id === item.id)!
    const member = item.id === 'box-1' || item.boxId === 'box-1'
    assert.deepEqual([next.x, next.y], [item.x + (member ? 80 : 0), item.y + (member ? 40 : 0)])
  }
  assert.deepEqual(M.parseBoard(M.serializeBoard(M.exportBoard(moved))), moved)
  const dissolved = M.removeItem(moved, 'box-1')
  assert.equal(dissolved.items.find((item) => item.id === 'wt-1')?.boxId, undefined)
  assert.deepEqual(dissolved.edges.map((edge) => edge.id), ['edge-1'])
  assert.ok(dissolved.items.some((item) => item.id === 'note-2'))
})

test('concurrent edits to card text and box membership survive a merge and a deleted box releases its cards', () => {
  const original = M.parseBoard(example)
  const boxed = M.addBox(original, { x: 375, y: 0, w: 300, h: 185 })
  const outside = M.setText(original, 'note-1', 'External text')
  const merged = M.mergeBoards(original, outside, boxed.board)
  assert.equal(merged.items[1].text, 'External text')
  assert.equal(merged.items[1].boxId, boxed.id)
  const mine = M.addNote(merged, { x: 500, y: 45 }, { text: 'New member' })
  const released = M.mergeBoards(merged, M.removeItem(merged, boxed.id), mine.board)
  assert.ok(released.items.every((item) => !item.boxId))
  assert.equal(JSON.parse(M.serializeBoard(released)).version, 1)
})

test('boxes and annotations drawn concurrently from one snapshot retain both pairs of endpoints', () => {
  const base = M.emptyBoard()
  function draw(editId: string, x: number) {
    const box = M.addBox(base, { x, y: 0, w: 160, h: 100 }, editId)
    const note = M.addNote(box.board, { x, y: 280 }, { text: editId })
    return M.connect(note.board, { id: box.id, side: 'bottom' }, { id: note.id, side: 'top' }, 'refs', editId).board
  }
  const first = draw('first', 0)
  const second = draw('second', 500)
  const merged = M.mergeBoards(base, first, second)
  assert.deepEqual(merged.items, [...first.items, ...second.items])
  assert.deepEqual(merged.edges, [...first.edges, ...second.edges])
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

// ---- D03: memos written by an agent and by the editor at the same time ------------------------

test('new notes get collision-resistant ids and old ids are kept', () => {
  const board = M.parseBoard(example)
  const a = M.addNote(board, { x: 0, y: 0 }, { text: 'a' })
  const b = M.addNote(board, { x: 0, y: 0 }, { text: 'b' })
  assert.match(a.id, /^note-[0-9a-z]{10}$/)
  assert.notEqual(a.id, b.id)
  assert.ok(a.board.items.some((item) => item.id === 'note-1'), 'the old note-1 id is untouched')
  let call = 0
  const seeded = M.newNoteId(['note-aaaaaaaaaa'], (bytes) => bytes.fill(call++ === 0 ? 10 : 11))
  assert.equal(seeded, 'note-bbbbbbbbbb', 'a taken id is never reused')
})

test('merge keeps a move on one side and a text change on the other for the same note', () => {
  const base = M.parseBoard(example)
  const outside = M.setText(base, 'note-1', 'hi\nAPI tests passed')
  const mine = M.moveItem(base, 'note-1', 900, 900)
  const { board, conflicts } = M.mergeBoardsDetailed(base, outside, mine)
  const note = board.items.find((item) => item.id === 'note-1')
  assert.equal(note?.text, 'hi\nAPI tests passed')
  assert.deepEqual([note?.x, note?.y], [900, 900])
  assert.equal(conflicts.length, 0)
})

test('merge keeps both notes when both sides add one', () => {
  const base = M.parseBoard(example)
  const outside = M.addNote(base, { x: 0, y: 0 }, { text: 'from agent' }).board
  const mine = M.addNote(base, { x: 0, y: 0 }, { text: 'from me' }).board
  const texts = M.mergeBoards(base, outside, mine).items.map((item) => item.text)
  assert.ok(texts.includes('from agent'))
  assert.ok(texts.includes('from me'))
})

test('merge keeps both notes when both sides created the same old-style id', () => {
  const base = M.emptyBoard()
  const make = (text: string) =>
    M.parseBoard(JSON.stringify({ ...base, items: [{ id: 'note-1', kind: 'note', x: 0, y: 0, w: 200, h: 140, text, color: 'yellow' }], pins: ['note-1'] }))
  const merged = M.mergeBoards(base, make('outside'), make('mine'))
  assert.deepEqual(merged.items.map((item) => item.text).sort(), ['mine', 'outside'])
  assert.equal(merged.pins.length, 2, 'each copy keeps its pin')
})

test('merge keeps pins of different notes made on both sides, and unpins on either side', () => {
  let base = M.parseBoard(example)
  const extra = M.addNote(base, { x: 0, y: 300 }, { text: 'second' })
  base = extra.board
  const outside = M.togglePin(base, extra.id)
  const mine = M.togglePin(M.addNote(base, { x: 0, y: 600 }, { text: 'third', pin: true }).board, 'note-1')
  const merged = M.mergeBoards(base, outside, mine)
  assert.ok(merged.pins.includes(extra.id), 'outside pin kept')
  assert.equal(merged.pins.length, 2, 'mine pin kept, note-1 unpinned by mine')
  assert.ok(!merged.pins.includes('note-1'))
})

test('the same text changed differently on both sides keeps outside and reports both versions', () => {
  const base = M.parseBoard(example)
  const outside = M.setText(base, 'note-1', 'agent-version')
  const mine = M.setText(base, 'note-1', 'human-draft')
  const { board, conflicts } = M.mergeBoardsDetailed(base, outside, mine)
  assert.equal(board.items.find((item) => item.id === 'note-1')?.text, 'agent-version')
  assert.deepEqual(conflicts, [{ id: 'note-1', base: 'hi', outside: 'agent-version', mine: 'human-draft' }])
})

test('a change wins over a deletion so reported work is not lost', () => {
  const base = M.parseBoard(example)
  const outside = M.setText(base, 'note-1', 'agent appended')
  const mine = M.removeItem(base, 'note-1')
  const merged = M.mergeBoards(base, outside, mine)
  assert.equal(merged.items.find((item) => item.id === 'note-1')?.text, 'agent appended')
  const untouched = M.mergeBoards(base, base, mine)
  assert.ok(!untouched.items.some((item) => item.id === 'note-1'), 'a plain deletion still sticks')
})

test('the v1 example fixture still merges with its old ids, lines and pins', async () => {
  // @ts-ignore -- Node builtin; the plugin typings carry no Node types
  const { readFile } = await import('node:fs/promises')
  const text = await readFile(new URL('../fixtures/example.worktree-board.json', import.meta.url), 'utf8')
  const base = M.parseBoard(text)
  const outside = M.setText(base, 'note-1', `${base.items.find((item) => item.id === 'note-1')?.text}\nAPI tests passed`)
  const mine = M.moveItem(base, 'wt-1', 0, 0)
  const merged = M.mergeBoards(base, outside, mine)
  assert.deepEqual(merged.edges, base.edges)
  assert.deepEqual(merged.pins, ['note-1'])
  assert.match(merged.items.find((item) => item.id === 'note-1')?.text ?? '', /API tests passed$/)
})

// ---- D04: undo only reverts the local edit -----------------------------------------------------

test('undo after an outside write reverts only the local move and keeps the agent text', () => {
  const before = M.parseBoard(example)
  const after = M.moveItem(before, 'note-1', 500, 500)
  const current = M.setText(after, 'note-1', 'hi\nagent-result')
  const undone = M.revertEdit(current, after, before)
  const note = undone.items.find((item) => item.id === 'note-1')
  assert.deepEqual([note?.x, note?.y], [400, 0])
  assert.equal(note?.text, 'hi\nagent-result')
  const redone = M.revertEdit(undone, before, after)
  const again = redone.items.find((item) => item.id === 'note-1')
  assert.deepEqual([again?.x, again?.y], [500, 500])
  assert.equal(again?.text, 'hi\nagent-result')
})

test('undo with no outside write returns exactly the earlier board', () => {
  const before = M.parseBoard(example)
  const after = M.bringToFront(M.moveItem(before, 'wt-1', 10, 10), 'wt-1')
  assert.deepEqual(M.revertEdit(after, after, before), before)
})

test('undoing an add keeps a note the agent added meanwhile', () => {
  const before = M.parseBoard(example)
  const added = M.addNote(before, { x: 0, y: 0 }, { text: 'mine' })
  const current = M.addNote(added.board, { x: 0, y: 0 }, { text: 'agent' }).board
  const undone = M.revertEdit(current, added.board, before)
  const texts = undone.items.map((item) => item.text)
  assert.ok(!texts.includes('mine'))
  assert.ok(texts.includes('agent'))
})
