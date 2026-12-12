// Canvas geometry in world units. Screen-pixel constants come from Knovum's
// canvas-chrome-metrics.ts and connector-gesture-controller.ts so controls keep the same size
// on screen at any zoom.

import type { Board, Edge, Item, Side } from './model'

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }

export const CONNECTOR = { offsetPx: 20, radiusPx: 9, hitPx: 13 } as const
export const SNAP_RADIUS_PX = 18
export const BOX_TITLE_HEIGHT = 28
export const GRID_SPACING = 25
export const ZOOM_MIN = 0.25
export const ZOOM_MAX = 3

export const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left']

export function sideAnchor(rect: Rect, side: Side): Point {
  if (side === 'top') return { x: rect.x + rect.w / 2, y: rect.y }
  if (side === 'right') return { x: rect.x + rect.w, y: rect.y + rect.h / 2 }
  if (side === 'bottom') return { x: rect.x + rect.w / 2, y: rect.y + rect.h }
  return { x: rect.x, y: rect.y + rect.h / 2 }
}

export function sideNormal(side: Side): Point {
  if (side === 'top') return { x: 0, y: -1 }
  if (side === 'right') return { x: 1, y: 0 }
  if (side === 'bottom') return { x: 0, y: 1 }
  return { x: -1, y: 0 }
}

/** Centre of the arrow control outside a side, `offsetPx` screen pixels from the edge. */
export function connectorControlCenter(rect: Rect, side: Side, zoom: number): Point {
  const anchor = sideAnchor(rect, side)
  const normal = sideNormal(side)
  const offset = CONNECTOR.offsetPx / zoom
  return { x: anchor.x + normal.x * offset, y: anchor.y + normal.y * offset }
}

function distanceToRect(point: Point, rect: Rect): number {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.w))
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.h))
  return Math.hypot(dx, dy)
}

/** Side of `rect` whose anchor is closest to `point`. */
export function nearestSide(rect: Rect, point: Point): Side {
  let best: Side = 'top'
  let bestDistance = Infinity
  for (const side of SIDES) {
    const anchor = sideAnchor(rect, side)
    const distance = Math.hypot(anchor.x - point.x, anchor.y - point.y)
    if (distance < bestDistance) {
      best = side
      bestDistance = distance
    }
  }
  return best
}

/**
 * The item a connector drag snaps to: the closest one whose frame is within the snap radius of
 * the pointer (inside counts as 0). Ties go to the item drawn on top (later in the list).
 */
export function snapTarget(
  items: readonly Item[],
  point: Point,
  zoom: number,
  excludeId: string
): { id: string; side: Side } | undefined {
  const radius = SNAP_RADIUS_PX / zoom
  let best: { id: string; side: Side } | undefined
  let bestIsCard = false
  let bestDistance = Infinity
  for (const item of items) {
    if (item.id === excludeId) continue
    // Only the title takes a box link. The tinted interior stays available for notes.
    const area = item.kind === 'box' ? { ...item, h: BOX_TITLE_HEIGHT } : item
    const distance = distanceToRect(point, area)
    if (best && distance === bestDistance && item.kind === 'box' && bestIsCard) continue
    if (distance <= radius && distance <= bestDistance) {
      best = { id: item.id, side: item.kind === 'box' ? 'top' : nearestSide(item, point) }
      bestIsCard = item.kind !== 'box'
      bestDistance = distance
    }
  }
  return best
}

/** Cubic curve leaving and entering perpendicular to the sides, as SVG path data. */
export function edgePath(from: Point, fromSide: Side, to: Point, toSide: Side | undefined): string {
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const bend = Math.min(120, Math.max(30, distance * 0.4))
  const n1 = sideNormal(fromSide)
  const c1 = { x: from.x + n1.x * bend, y: from.y + n1.y * bend }
  const n2 = toSide ? sideNormal(toSide) : { x: 0, y: 0 }
  const c2 = { x: to.x + n2.x * bend, y: to.y + n2.y * bend }
  return `M ${from.x} ${from.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${to.x} ${to.y}`
}

/** Point at t=0.5 on the same cubic, for the edge label. */
export function edgeMidpoint(from: Point, fromSide: Side, to: Point, toSide: Side): Point {
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const bend = Math.min(120, Math.max(30, distance * 0.4))
  const n1 = sideNormal(fromSide)
  const n2 = sideNormal(toSide)
  const c1 = { x: from.x + n1.x * bend, y: from.y + n1.y * bend }
  const c2 = { x: to.x + n2.x * bend, y: to.y + n2.y * bend }
  return {
    x: 0.125 * from.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * to.x,
    y: 0.125 * from.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * to.y
  }
}

export function clampZoom(zoom: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom))
}

export function boundsOf(items: readonly Rect[]): Rect | undefined {
  if (!items.length) return undefined
  const minX = Math.min(...items.map((r) => r.x))
  const minY = Math.min(...items.map((r) => r.y))
  const maxX = Math.max(...items.map((r) => r.x + r.w))
  const maxY = Math.max(...items.map((r) => r.y + r.h))
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

/** Screen = world * zoom + (x, y). `x`/`y` are in screen pixels. */
export type Camera = { x: number; y: number; zoom: number }

export function screenToWorld(camera: Camera, point: Point): Point {
  return { x: (point.x - camera.x) / camera.zoom, y: (point.y - camera.y) / camera.zoom }
}

export function worldToScreen(camera: Camera, point: Point): Point {
  return { x: point.x * camera.zoom + camera.x, y: point.y * camera.zoom + camera.y }
}

/** Zooms so the world point under `screenPoint` stays under it. */
export function zoomAt(camera: Camera, screenPoint: Point, nextZoom: number): Camera {
  const zoom = clampZoom(nextZoom)
  const world = screenToWorld(camera, screenPoint)
  return { zoom, x: screenPoint.x - world.x * zoom, y: screenPoint.y - world.y * zoom }
}

/** Camera that puts the centre of `rect` at the centre of a `viewport`-sized view. */
export function centerOn(rect: Rect, viewport: { w: number; h: number }, zoom: number): Camera {
  const z = clampZoom(zoom)
  return {
    zoom: z,
    x: viewport.w / 2 - (rect.x + rect.w / 2) * z,
    y: viewport.h / 2 - (rect.y + rect.h / 2) * z
  }
}

/** Camera that fits every item with `padding` screen pixels, never zooming in past 1. */
export function fitCamera(items: readonly Rect[], viewport: { w: number; h: number }, padding = 64): Camera {
  const bounds = boundsOf(items)
  if (!bounds) return { x: viewport.w / 2, y: viewport.h / 2, zoom: 1 }
  const zoom = clampZoom(
    Math.min(
      1,
      (viewport.w - padding * 2) / Math.max(bounds.w, 1),
      (viewport.h - padding * 2) / Math.max(bounds.h, 1)
    )
  )
  return centerOn(bounds, viewport, zoom)
}

/** Where an edge starts and ends, read from the items' current frames. */
export function edgeEndpoints(board: Board, edge: Edge): { from: Point; to: Point } | undefined {
  const from = board.items.find((item) => item.id === edge.from)
  const to = board.items.find((item) => item.id === edge.to)
  if (!from || !to) return undefined
  return { from: sideAnchor(from, edge.fromSide), to: sideAnchor(to, edge.toSide) }
}

/** The topmost item under a world point, if any. */
export function itemAt(items: readonly Item[], point: Point): Item | undefined {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i]
    if (point.x >= item.x && point.x <= item.x + item.w && point.y >= item.y && point.y <= item.y + item.h) {
      return item
    }
  }
  return undefined
}
