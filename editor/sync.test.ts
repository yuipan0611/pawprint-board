import { assert, mockEditorHost, test } from 'orca/testing'
import * as M from './model'
import { start } from './sync'

const first = M.addNote({ ...M.emptyBoard(), background: 'white' }, { x: 0, y: 0 }, { text: 'first', pin: true })
const saved = M.serializeBoard(first.board)
const noteId = first.id

test('an edit is saved to the file and reads back the same after reopening', async () => {
  const host = mockEditorHost({ text: saved })
  const doc = await start()
  assert.equal(doc.value.items[0].text, 'first')
  let board = M.setText(doc.value, noteId, 'edited offline')
  board = M.setBackground(board, 'dark')
  board = M.moveItem(board, noteId, 320, 40)
  board = M.addWorktree(board, { x: 0, y: 300 }, { name: 'api', branch: 'fix/api', source: 'manual' }).board
  board = M.setPrUrl(board, 'wt-1', 'https://github.com/acme/app/pull/3')
  board = M.connect(board, { id: noteId, side: 'bottom' }, { id: 'wt-1', side: 'top' }).board
  doc.change(board)
  await host.flush()
  doc.dispose()

  // reopen: a fresh session reads only what was written to the file
  const text = host.text as string
  host.dispose()
  const reopened = mockEditorHost({ text })
  const again = await start()
  assert.deepEqual(again.value, board)
  assert.equal(again.value.background, 'dark')
  assert.deepEqual(again.value.pins, [noteId])
  assert.equal(again.value.items[1].prUrl, 'https://github.com/acme/app/pull/3')
  again.dispose()
  reopened.dispose()
})

test('an agent writing the board while an edit waits keeps both changes', async () => {
  const host = mockEditorHost({ text: saved })
  const doc = await start()
  doc.change(M.moveItem(doc.value, noteId, 500, 500))
  const outside = M.addNote(M.parseBoard(saved), { x: 900, y: 0 }, { text: 'from an agent' }).board
  host.replace(M.serializeBoard(outside))
  await host.flush()
  const final = M.parseBoard(host.text as string)
  assert.equal(final.items.length, 2)
  assert.deepEqual([final.items[0].x, final.items[0].y], [500, 500])
  assert.equal(final.items[1].text, 'from an agent')
  doc.dispose()
  host.dispose()
})

test('an agent appending to the note being moved keeps both the move and the text', async () => {
  const host = mockEditorHost({ text: saved })
  const doc = await start()
  doc.change(M.moveItem(doc.value, noteId, 700, 80))
  host.replace(M.serializeBoard(M.setText(M.parseBoard(saved), noteId, 'first\nagent-result')))
  await host.flush()
  const note = M.parseBoard(host.text as string).items[0]
  assert.deepEqual([note.x, note.y], [700, 80])
  assert.equal(note.text, 'first\nagent-result')
  doc.dispose()
  host.dispose()
})

test('the same note text changed here and outside keeps the file text and reports both versions', async () => {
  const host = mockEditorHost({ text: saved })
  const reported: M.TextConflict[] = []
  const doc = await start((conflicts) => reported.push(...conflicts))
  doc.change(M.setText(doc.value, noteId, 'human-draft'))
  host.replace(M.serializeBoard(M.setText(M.parseBoard(saved), noteId, 'agent-version')))
  await host.flush()
  assert.equal(M.parseBoard(host.text as string).items[0].text, 'agent-version')
  assert.deepEqual(reported, [{ id: noteId, base: 'first', outside: 'agent-version', mine: 'human-draft' }])
  doc.dispose()
  host.dispose()
})

test('a box move merges an outside member text edit and reopens with the attached reference', async () => {
  const boxed = M.addBox(M.parseBoard(saved), { x: -150, y: -100, w: 360, h: 240 })
  const note = M.addNote(boxed.board, { x: 0, y: 400 }, { text: 'Outside the box' })
  const base = M.connect(note.board, { id: boxed.id, side: 'bottom' }, { id: note.id, side: 'top' }, 'refs').board
  const host = mockEditorHost({ text: M.serializeBoard(base) })
  const doc = await start()
  doc.change(M.moveItem(doc.value, boxed.id, -50, -50))
  host.replace(M.serializeBoard(M.setText(base, noteId, 'External text')))
  await host.flush()
  const text = host.text as string
  doc.dispose()
  host.dispose()

  const reopen = mockEditorHost({ text })
  const again = await start()
  assert.deepEqual(again.value.items.map((item) => [item.id, item.x, item.y]), [
    [noteId, 0, -20], [boxed.id, -50, -50], [note.id, -100, 330]
  ])
  assert.deepEqual([again.value.items[0].boxId, again.value.items[0].text], [boxed.id, 'External text'])
  assert.deepEqual(again.value.edges, base.edges)
  again.dispose()
  reopen.dispose()
})
