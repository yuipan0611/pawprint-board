import { assert, test } from 'orca/testing'
import * as G from './geometry'
import * as M from './model'

const a: M.Item = { id: 'a', kind: 'note', x: 0, y: 0, w: 200, h: 100 }
const b: M.Item = { id: 'b', kind: 'note', x: 400, y: 0, w: 200, h: 100 }

test('the four arrows sit outside each side at a fixed screen distance', () => {
  const top = G.connectorControlCenter(a, 'top', 2)
  assert.deepEqual(top, { x: 100, y: -10 })
  assert.deepEqual(G.connectorControlCenter(a, 'right', 1), { x: 220, y: 50 })
  assert.deepEqual(G.connectorControlCenter(a, 'bottom', 1), { x: 100, y: 120 })
  assert.deepEqual(G.connectorControlCenter(a, 'left', 1), { x: -20, y: 50 })
})

test('a connecting drag snaps to the nearest item and side near the pointer, not itself', () => {
  assert.deepEqual(G.snapTarget([a, b], { x: 390, y: 50 }, 1, 'a'), { id: 'b', side: 'left' })
  assert.equal(G.snapTarget([a, b], { x: 300, y: 50 }, 1, 'a'), undefined, 'blank space: no target')
  assert.equal(G.snapTarget([a, b], { x: 100, y: 50 }, 1, 'a'), undefined, 'never the source')
  // the snap radius is in screen pixels, so it shrinks in world units when zoomed in
  assert.deepEqual(G.snapTarget([a, b], { x: 385, y: 50 }, 1, 'a'), { id: 'b', side: 'left' })
  assert.equal(G.snapTarget([a, b], { x: 385, y: 50 }, 2, 'a'), undefined)
})

test('moving an item moves the ends of its lines', () => {
  let board: M.Board = { ...M.emptyBoard(), items: [a, b] }
  board = M.connect(board, { id: 'a', side: 'right' }, { id: 'b', side: 'left' }).board
  const edge = board.edges[0]
  assert.deepEqual(G.edgeEndpoints(board, edge), { from: { x: 200, y: 50 }, to: { x: 400, y: 50 } })
  board = M.moveItem(board, 'b', 500, 300)
  assert.deepEqual(G.edgeEndpoints(board, edge), { from: { x: 200, y: 50 }, to: { x: 500, y: 350 } })
  assert.match(G.edgePath({ x: 200, y: 50 }, 'right', { x: 500, y: 350 }, 'left'), /^M 200 50 C .* 500 350$/)
})

test('a box takes links on its title while its interior accepts annotation drops', () => {
  const box: M.Item = { kind: 'box', id: 'box', x: 0, y: 0, w: 420, h: 300 }
  assert.equal(G.snapTarget([box], { x: 210, y: 120 }, 1, 'source'), undefined)
  assert.deepEqual(G.snapTarget([box], { x: 210, y: 12 }, 1, 'source'), { id: 'box', side: 'top' })
  assert.equal(G.snapTarget([a, box], { x: 80, y: 10 }, 1, 'source')?.id, a.id)
})

test('screen and world points convert both ways', () => {
  const camera = { x: 30, y: -20, zoom: 2 }
  const world = G.screenToWorld(camera, { x: 130, y: 80 })
  assert.deepEqual(world, { x: 50, y: 50 })
  assert.deepEqual(G.worldToScreen(camera, world), { x: 130, y: 80 })
})

test('zooming keeps the point under the cursor in place and stays within limits', () => {
  const camera = { x: 10, y: 10, zoom: 1 }
  const cursor = { x: 300, y: 200 }
  const before = G.screenToWorld(camera, cursor)
  const zoomed = G.zoomAt(camera, cursor, 2)
  assert.deepEqual(G.screenToWorld(zoomed, cursor), before)
  assert.equal(G.zoomAt(camera, cursor, 100).zoom, G.ZOOM_MAX)
  assert.equal(G.zoomAt(camera, cursor, 0.01).zoom, G.ZOOM_MIN)
})

test('focusing a pinned note centres it without changing where it is', () => {
  const note = { x: 1200, y: -800, w: 200, h: 140 }
  const camera = G.centerOn(note, { w: 1000, h: 600 }, 1)
  assert.deepEqual(G.worldToScreen(camera, { x: 1300, y: -730 }), { x: 500, y: 300 })
})

test('fit shows every item without zooming in past 100%', () => {
  const camera = G.fitCamera([a, b], { w: 2000, h: 1000 })
  assert.equal(camera.zoom, 1)
  const small = G.fitCamera([a, b], { w: 400, h: 300 })
  assert.ok(small.zoom < 1)
  const left = G.worldToScreen(small, { x: 0, y: 0 })
  const right = G.worldToScreen(small, { x: 600, y: 100 })
  assert.ok(left.x >= 0 && right.x <= 400)
})

test('the item under a point is the topmost one', () => {
  const over: M.Item = { ...b, id: 'c', x: 100 }
  assert.equal(G.itemAt([a, over], { x: 150, y: 50 })?.id, 'c')
  assert.equal(G.itemAt([a, over], { x: 900, y: 50 }), undefined)
})
