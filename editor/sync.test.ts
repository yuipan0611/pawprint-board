import { assert, mockEditorHost, test } from 'orca/testing'
import * as M from './model'
import { start } from './sync'

const saved = M.serializeBoard(
  M.addNote({ ...M.emptyBoard(), background: 'white' }, { x: 0, y: 0 }, { text: 'first', pin: true }).board
)

test('an edit is saved to the file and reads back the same after reopening', async () => {
  const host = mockEditorHost({ text: saved })
  const doc = await start()
  assert.equal(doc.value.items[0].text, 'first')
  let board = M.setText(doc.value, 'note-1', 'edited offline')
  board = M.setBackground(board, 'dark')
  board = M.moveItem(board, 'note-1', 320, 40)
  board = M.addWorktree(board, { x: 0, y: 300 }, { name: 'api', branch: 'fix/api', source: 'manual' }).board
  board = M.setPrUrl(board, 'wt-1', 'https://github.com/acme/app/pull/3')
  board = M.connect(board, { id: 'note-1', side: 'bottom' }, { id: 'wt-1', side: 'top' }).board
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
  assert.deepEqual(again.value.pins, ['note-1'])
  assert.equal(again.value.items[1].prUrl, 'https://github.com/acme/app/pull/3')
  again.dispose()
  reopened.dispose()
})

test('an agent writing the board while an edit waits keeps both changes', async () => {
  const host = mockEditorHost({ text: saved })
  const doc = await start()
  doc.change(M.moveItem(doc.value, 'note-1', 500, 500))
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
