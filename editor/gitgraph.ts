// Lays out Git history as cat-paw paths: one column per open line of history, a coat per path,
// and markings per path segment. Pure and deterministic. The layout streams: a commit's place, its
// path and that path's coat depend only on the commits above it, so loading older commits never
// moves what is already drawn. Rules: docs/design/pawprint-board/git-graph-cat-paw-palette.md

import type { GitCommit } from './protocol'

// ---- geometry (graph units = CSS pixels in the history panel) -------------------------------------
export const ROW_H = 40
export const COL_W = 34
export const ARM_W = 22
export const LEFT = 18
export const TOP = 64
/** Markings repeat in blocks of this height, counted from a fixed reference row. */
export const SEGMENT = 64
/** A column freed by an ended path stays empty this many rows, so a new paw and its name fit. */
const REUSE_GAP = 2

export const colX = (col: number) => LEFT + col * COL_W + ARM_W / 2
export const rowY = (row: number) => TOP + row * ROW_H
/** Centre of a path's paw, just above its newest commit. */
export const pawY = (row: number) => rowY(row) - 22

// ---- coats ----------------------------------------------------------------------------------------
export type CoatId = 'ginger' | 'gray' | 'black' | 'white' | 'tuxedo' | 'calico'
export type Coat = {
  id: CoatId
  name: string
  base: string
  /** Marking colours; empty for plain coats. */
  marks: readonly string[]
  pads: string
  /** Paw fill: the coat's base, except the tuxedo's white paw. */
  paw: string
}

export const COATS: readonly Coat[] = [
  { id: 'ginger', name: 'Ginger tabby', base: '#E7BD84', marks: ['#BC8559'], pads: '#D59692', paw: '#E7BD84' },
  { id: 'gray', name: 'Gray tabby', base: '#B8B3AC', marks: ['#837E7B'], pads: '#BC8F91', paw: '#B8B3AC' },
  { id: 'black', name: 'Black', base: '#54515A', marks: [], pads: '#A38E95', paw: '#54515A' },
  { id: 'white', name: 'White', base: '#F3ECE0', marks: [], pads: '#D8AAA9', paw: '#F3ECE0' },
  { id: 'tuxedo', name: 'Tuxedo', base: '#58545A', marks: ['#EDE5D9'], pads: '#C5979D', paw: '#EDE5D9' },
  { id: 'calico', name: 'Calico', base: '#EFE4D1', marks: ['#C68E62', '#6B6466'], pads: '#D59B98', paw: '#EFE4D1' }
]

/**
 * Coats that read alike side by side: white/tuxedo paws, white/calico arms and paws (a short calico
 * arm may show no patch), gray tabby/black and black/tuxedo arms.
 */
const SIMILAR: readonly (readonly [number, number])[] = [[3, 4], [3, 5], [1, 2], [2, 4]]

export function coatsClash(a: number, b: number): boolean {
  return a === b || SIMILAR.some(([x, y]) => (a === x && b === y) || (a === y && b === x))
}

// ---- hashing ----------------------------------------------------------------------------------------
export function hash32(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- layout ----------------------------------------------------------------------------------------
export type GitPath = {
  index: number
  /** Stable identity: repo + full branch ref at the tip, or repo + the tip commit. */
  key: string
  /** Short branch name at the tip (`feat/pay`), or null for a merged, deleted branch. */
  name: string | null
  /** Every local branch ref at the tip, best first. */
  refs: string[]
  col: number
  coat: number
  /** Rows of this path's commits, newest first. */
  rows: number[]
  /** Row of the merge that opened this column before its first commit appeared, if any. */
  openedAt: number | null
  /** The path goes on below the loaded commits. */
  continues: boolean
}

export type GitLink = {
  /** `merge`: a merge commit to its other parent. `fork`: a path's oldest commit to its parent. */
  kind: 'merge' | 'fork'
  from: { row: number; col: number }
  /** The column the link runs down before it turns into its target. */
  via: number
  /** Null while the target is below the loaded commits. */
  to: { row: number; col: number } | null
  /** Paths the link joins; a highlighted path keeps its own links bright. */
  paths: number[]
}

export type GitLayout = {
  commits: readonly GitCommit[]
  /** Commit row → column and path. */
  cells: { col: number; path: number }[]
  paths: GitPath[]
  links: GitLink[]
  columns: number
  /** Columns in use at each row (arms, links and reserved lines), for placing its label. */
  widths: number[]
  /** Row the markings count their segments from (the anchor commit's row, else 0). */
  originRow: number
}

export type LayoutOptions = {
  /** Identifies the repository in path keys. */
  repo: string
  /** Coats chosen earlier, by path key. Read first and filled in with new choices. */
  coats?: Map<string, number>
  /** A commit whose row stays the markings' reference when newer commits arrive above it. */
  anchor?: string
}

const DEFAULT_BRANCHES = ['main', 'master', 'trunk', 'develop']

function shortName(ref: string): string {
  return ref.replace(/^refs\/(heads|remotes)\//, '')
}

function branchRefs(commit: GitCommit): string[] {
  const refs = commit.refs.filter(ref => ref.startsWith('refs/heads/') || (ref.startsWith('refs/remotes/') && !ref.endsWith('/HEAD')))
  return refs.sort((a, b) => {
    const remoteOrder = Number(a.startsWith('refs/remotes/')) - Number(b.startsWith('refs/remotes/'))
    if (remoteOrder) return remoteOrder
    const da = DEFAULT_BRANCHES.indexOf(shortName(a))
    const db = DEFAULT_BRANCHES.indexOf(shortName(b))
    if (da !== db) return (da < 0 ? 99 : da) - (db < 0 ? 99 : db)
    return a < b ? -1 : a > b ? 1 : 0
  })
}

type Lane = { expect: string; path: number }

export function layoutGraph(commits: readonly GitCommit[], options: LayoutOptions): GitLayout {
  const coats = options.coats ?? new Map<string, number>()
  const lanes: (Lane | null)[] = []
  const freedAt: number[] = []
  const paths: GitPath[] = []
  const links: GitLink[] = []
  const cells: { col: number; path: number }[] = []
  /** Links waiting for their target commit, by its hash. */
  const waiting = new Map<string, { from: { row: number; col: number }; via: number; path: number }[]>()
  const hasHead = new Set<number>()
  const widths: number[] = []
  let columns = 0

  const freeColumn = (row: number): number => {
    for (let col = 0; col < lanes.length; col++) {
      if (!lanes[col] && row - (freedAt[col] ?? -Infinity) >= REUSE_GAP) return col
    }
    return lanes.length
  }
  const occupy = (col: number, lane: Lane) => {
    lanes[col] = lane
    columns = Math.max(columns, col + 1)
  }
  const free = (col: number, row: number) => {
    lanes[col] = null
    freedAt[col] = row
  }
  /** Which line keeps its column where lines meet: the default branch, HEAD's, a named one. */
  const rank = (path: GitPath): number =>
    (path.name && DEFAULT_BRANCHES.includes(path.name) ? 8 : 0) +
    (hasHead.has(path.index) ? 4 : 0) +
    (path.name ? 2 : 0) +
    (path.rows.length ? 1 : 0)

  const chooseCoat = (key: string, name: string | null, col: number): number => {
    const remembered = coats.get(key)
    if (remembered !== undefined) return remembered
    const near: number[] = []
    const far: number[] = []
    for (const [offset, into] of [[-1, near], [1, near], [-2, far], [2, far]] as const) {
      const lane = lanes[col + offset]
      const coat = lane && paths[lane.path].rows.length ? paths[lane.path].coat : -1
      if (coat >= 0) into.push(coat)
    }
    const preferred = name && DEFAULT_BRANCHES.includes(name) ? 0 : hash32(key) % COATS.length
    const order = COATS.map((_, i) => (preferred + i) % COATS.length)
    const choice =
      order.find((c) => !near.some((n) => coatsClash(c, n)) && !far.includes(c)) ??
      order.find((c) => !near.some((n) => coatsClash(c, n))) ??
      preferred
    coats.set(key, choice)
    return choice
  }

  commits.forEach((commit, row) => {
    const hits: number[] = []
    lanes.forEach((lane, col) => {
      if (lane?.expect === commit.hash) hits.push(col)
    })

    let col: number
    let pathIndex: number
    if (!hits.length) {
      col = freeColumn(row)
      pathIndex = paths.length
      paths.push({ index: pathIndex, key: '', name: null, refs: [], col, coat: 0, rows: [], openedAt: null, continues: false })
    } else {
      col = hits.reduce((best, candidate) => {
        const a = paths[lanes[best]!.path]
        const b = paths[lanes[candidate]!.path]
        return rank(b) > rank(a) ? candidate : best
      }, hits[0])
      pathIndex = lanes[col]!.path
      for (const other of hits) {
        if (other === col) continue
        const ended = paths[lanes[other]!.path]
        if (ended.rows.length) {
          links.push({
            kind: 'fork',
            from: { row: ended.rows[ended.rows.length - 1], col: other },
            via: other,
            to: { row, col },
            paths: [ended.index, pathIndex]
          })
        }
        free(other, row)
      }
    }

    columns = Math.max(columns, col + 1)
    const path = paths[pathIndex]
    if (!path.rows.length) {
      // The path's newest commit names it and picks its coat.
      const refs = branchRefs(commit)
      path.refs = refs
      path.name = refs.length ? shortName(refs[0]) : null
      path.key = `${options.repo}\u0000${refs.length ? refs[0] : `commit:${commit.hash}`}`
      if (commit.refs.includes('HEAD')) hasHead.add(pathIndex)
      lanes[col] = { expect: commit.hash, path: pathIndex }
      path.coat = chooseCoat(path.key, path.name, col)
    }
    path.rows.push(row)
    cells.push({ col, path: pathIndex })

    for (const link of waiting.get(commit.hash) ?? []) {
      links.push({ kind: 'merge', from: link.from, via: link.via, to: { row, col }, paths: [link.path, pathIndex] })
    }
    waiting.delete(commit.hash)

    const [first, ...others] = commit.parents
    if (first) occupy(col, { expect: first, path: pathIndex })
    else free(col, row)

    for (const parent of others) {
      let via = lanes.findIndex((lane) => lane?.expect === parent)
      if (via < 0) {
        via = freeColumn(row)
        const opened = paths.length
        paths.push({ index: opened, key: '', name: null, refs: [], col: via, coat: 0, rows: [], openedAt: row, continues: false })
        occupy(via, { expect: parent, path: opened })
      }
      const list = waiting.get(parent) ?? []
      list.push({ from: { row, col }, via, path: pathIndex })
      waiting.set(parent, list)
    }
    let width = Math.max(col, ...hits) + 1
    lanes.forEach((lane, index) => {
      if (lane) width = Math.max(width, index + 1)
    })
    widths.push(width)
  })

  // Lines still open at the bottom continue below the loaded commits.
  for (const lane of lanes) if (lane) paths[lane.path].continues = true
  for (const list of waiting.values()) {
    for (const link of list) links.push({ kind: 'merge', from: link.from, via: link.via, to: null, paths: [link.path] })
  }

  const anchorRow = options.anchor ? commits.findIndex((commit) => commit.hash === options.anchor) : -1
  return {
    commits,
    cells,
    paths: paths.filter((path) => path.rows.length),
    links,
    columns,
    widths,
    originRow: anchorRow >= 0 ? anchorRow : 0
  }
}

// ---- drawing helpers ------------------------------------------------------------------------------
/** Where a row's label starts: right of every column in use there and of paws starting below. */
export function labelX(layout: GitLayout, row: number): number {
  return LEFT + Math.max(layout.widths[row] ?? 1, layout.widths[row + 1] ?? 0) * COL_W + 6
}

/** Top and bottom of a path's arm in graph units. */
export function armSpan(path: GitPath, layout: GitLayout): { top: number; bottom: number } {
  const top = pawY(path.rows[0])
  const last = path.rows[path.rows.length - 1]
  const bottom = path.continues ? rowY(layout.commits.length - 1) + ROW_H : rowY(last) + 8
  return { top, bottom }
}

/** SVG path for a parent link: out of its commit, down its column, into its target. */
export function linkPath(link: GitLink, layout: GitLayout): string {
  const x1 = colX(link.from.col)
  const y1 = rowY(link.from.row)
  const xv = colX(link.via)
  const end = link.to ? { x: colX(link.to.col), y: rowY(link.to.row) } : { x: xv, y: rowY(layout.commits.length - 1) + ROW_H }
  const parts = [`M${x1} ${y1}`]
  let y = y1
  if (link.via !== link.from.col) {
    y = y1 + ROW_H * 0.6
    parts.push(`C${x1} ${y1 + ROW_H * 0.4} ${xv} ${y1 + ROW_H * 0.2} ${xv} ${y}`)
  }
  if (end.x === xv) {
    parts.push(`L${xv} ${end.y}`)
  } else {
    const turn = Math.max(y, end.y - ROW_H * 0.6)
    if (turn > y) parts.push(`L${xv} ${turn}`)
    parts.push(`C${xv} ${turn + (end.y - turn) * 0.6} ${end.x} ${end.y - (end.y - turn) * 0.6} ${end.x} ${end.y}`)
  }
  return parts.join(' ')
}

// ---- markings ----------------------------------------------------------------------------------------
/** One painted shape, relative to the arm's centre line and its segment's top. */
export type Mark = { kind: 'stripe' | 'patch'; color: string; x: number; y: number; w: number; h: number; angle: number }

/**
 * The markings of one segment of one path. The same path key, coat and segment always give the
 * same shapes, wherever the path is drawn, so scrolling, reloading and re-routing keep them.
 */
export function segmentMarks(coatIndex: number, key: string, segment: number): Mark[] {
  const coat = COATS[coatIndex]
  if (!coat || !coat.marks.length) return []
  const next = random(hash32(`${key}#${segment}`))
  const marks: Mark[] = []
  if (coat.id === 'ginger' || coat.id === 'gray') {
    const count = next() < 0.55 ? 2 : 1
    for (let i = 0; i < count; i++) {
      const long = next() < 0.6
      const side = next() < 0.5 ? -1 : 1
      const h = 5 + next() * 3.5
      const w = long ? ARM_W * 1.4 : ARM_W * (0.55 + next() * 0.25)
      marks.push({
        kind: 'stripe',
        color: coat.marks[0],
        x: long ? 0 : side * (ARM_W / 2 - w / 2 + 3),
        y: ((i + 0.5) * SEGMENT) / count + (next() - 0.5) * 12,
        w,
        h,
        angle: Math.round((next() - 0.5) * 24)
      })
    }
  } else if (coat.id === 'calico') {
    if (next() < 0.8) {
      const r = 7 + next() * 6
      const side = next() < 0.5 ? -1 : 1
      marks.push({
        kind: 'patch',
        color: coat.marks[(segment + hash32(key)) % 2 === 0 ? 0 : 1],
        x: side * (ARM_W / 2 - r * 0.35),
        y: 12 + next() * (SEGMENT - 24),
        w: 2 * r,
        h: 2 * r * (0.8 + next() * 0.4),
        angle: Math.round((next() - 0.5) * 40)
      })
    }
  } else if (coat.id === 'tuxedo') {
    // Big white patches from the edge, often enough that a tuxedo arm still reads as one far from its
    // white paw and is not taken for a black cat.
    if (next() < 0.6) {
      const r = 6.5 + next() * 3.5
      const side = next() < 0.5 ? -1 : 1
      marks.push({ kind: 'patch', color: coat.marks[0], x: side * (ARM_W / 2 - 1), y: 12 + next() * (SEGMENT - 24), w: 2 * r, h: 2.7 * r, angle: 0 })
    }
  }
  return marks
}

/** Segments an arm spans, counted from the layout's reference row. */
export function armSegments(path: GitPath, layout: GitLayout): { segment: number; top: number }[] {
  const { top, bottom } = armSpan(path, layout)
  const origin = rowY(layout.originRow)
  const first = Math.floor((top - origin) / SEGMENT)
  const last = Math.floor((bottom - origin) / SEGMENT)
  const segments: { segment: number; top: number }[] = []
  for (let segment = first; segment <= last; segment++) segments.push({ segment, top: origin + segment * SEGMENT })
  return segments
}
