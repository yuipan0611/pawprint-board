import { assert, test } from 'orca/testing'
import type { GitCommit } from './protocol'
import {
  COATS,
  armSegments,
  armSpan,
  coatsClash,
  layoutGraph,
  linkPath,
  segmentMarks,
  type GitLayout
} from './gitgraph'

const h = (n: number) => n.toString(16).padStart(40, '0')
const c = (hash: string, parents: string[], refs: string[] = [], subject = hash.slice(-4)): GitCommit => ({
  hash, parents, refs, subject, author: 'Mia', time: 0
})

/**
 * A made-up but Git-shaped history: commits on main and feature branches, merges, some merged
 * branches deleted. Returned newest first in Git's topological order (a line is followed down its
 * first parents before the next starts), like `git log --topo-order`.
 */
function history(count: number, seed = 7): GitCommit[] {
  let state = seed
  const next = () => ((state = (Math.imul(state, 1103515245) + 12345) >>> 0) / 4294967296)
  const made: { hash: string; parents: string[] }[] = []
  const tips = new Map<string, string>()
  const add = (parents: string[]) => {
    const hash = h(made.length + 1)
    made.push({ hash, parents })
    return hash
  }
  tips.set('main', add([]))
  let feature = 0
  while (made.length < count) {
    const roll = next()
    const features = [...tips.keys()].filter((name) => name !== 'main')
    if (roll < 0.14 && features.length < 6) {
      const from = next() < 0.8 ? 'main' : features[Math.floor(next() * features.length)] ?? 'main'
      tips.set(`feat/${++feature}`, tips.get(from)!)
    } else if (roll < 0.26 && features.length) {
      const name = features[Math.floor(next() * features.length)]
      tips.set('main', add([tips.get('main')!, tips.get(name)!]))
      if (next() < 0.7) tips.delete(name)
    } else {
      const names = [...tips.keys()]
      const name = next() < 0.4 ? 'main' : names[Math.floor(next() * names.length)]
      tips.set(name, add([tips.get(name)!]))
    }
  }
  const refs = new Map<string, string[]>()
  for (const [name, hash] of tips) refs.set(hash, [...(refs.get(hash) ?? []), ...(name === 'main' ? ['HEAD'] : []), `refs/heads/${name}`])
  const children = new Map<string, number>()
  for (const commit of made) for (const parent of commit.parents) children.set(parent, (children.get(parent) ?? 0) + 1)
  const byHash = new Map(made.map((commit) => [commit.hash, commit]))
  const ready = made.filter((commit) => !children.get(commit.hash))
  const out: GitCommit[] = []
  while (ready.length) {
    const commit = ready.pop()!
    out.push(c(commit.hash, commit.parents, refs.get(commit.hash) ?? []))
    for (const parent of [...commit.parents].reverse()) {
      const left = children.get(parent)! - 1
      children.set(parent, left)
      if (!left) ready.push(byHash.get(parent)!)
    }
  }
  return out
}

/** Every marking an arm would paint inside rows [0, rows), by path key and segment. */
function marksWithin(layout: GitLayout, rows: number): Map<string, string> {
  const result = new Map<string, string>()
  const limit = 64 + rows * 40 - 40 // rowY(rows - 1)
  for (const path of layout.paths) {
    for (const { segment, top } of armSegments(path, layout)) {
      if (top + 64 > limit) continue
      result.set(`${path.key}#${segment}#${path.col}`, JSON.stringify(segmentMarks(path.coat, path.key, segment)))
    }
  }
  return result
}

test('a straight history is one path in one column', () => {
  const commits = [c(h(3), [h(2)], ['HEAD', 'refs/heads/main']), c(h(2), [h(1)]), c(h(1), [])]
  const layout = layoutGraph(commits, { repo: 'r' })
  assert.equal(layout.columns, 1)
  assert.equal(layout.paths.length, 1)
  assert.equal(layout.paths[0].name, 'main')
  assert.deepEqual(layout.paths[0].rows, [0, 1, 2])
  assert.equal(layout.paths[0].continues, false)
  assert.equal(layout.links.length, 0)
  assert.equal(COATS[layout.paths[0].coat].id, 'ginger')
})

test('a merged branch gets its own column, a merge link and a fork link back to main', () => {
  const [S, A, F, P, M] = [h(1), h(2), h(3), h(4), h(5)]
  const commits = [
    c(M, [F, P], ['HEAD', 'refs/heads/main', 'refs/tags/v1'], 'Merge payment'),
    c(P, [A], ['refs/heads/feat/pay'], 'Update payment flow'),
    c(F, [A], [], 'Fix API limits'),
    c(A, [S], [], 'Add checkout UI'),
    c(S, [], [], 'Start checkout')
  ]
  const layout = layoutGraph(commits, { repo: 'r' })
  assert.deepEqual(layout.cells.map((cell) => cell.col), [0, 1, 0, 0, 0])
  const [main, pay] = layout.paths
  assert.equal(main.name, 'main')
  assert.deepEqual(main.rows, [0, 2, 3, 4])
  assert.equal(pay.name, 'feat/pay')
  assert.deepEqual(pay.rows, [1])
  assert.equal(pay.openedAt, 0)
  assert.deepEqual(
    layout.links.map(({ kind, from, via, to }) => ({ kind, from, via, to })),
    [
      { kind: 'merge', from: { row: 0, col: 0 }, via: 1, to: { row: 1, col: 1 } },
      { kind: 'fork', from: { row: 1, col: 1 }, via: 1, to: { row: 3, col: 0 } }
    ]
  )
  assert.ok(!coatsClash(main.coat, pay.coat))
  for (const link of layout.links) assert.match(linkPath(link, layout), /^M[\d. ]+( [CL][\d. ]+)+$/)
})

test('main keeps its column where a feature branch meets it, even when the feature is newer', () => {
  const [A, B, X, Y] = [h(1), h(2), h(3), h(4)]
  const commits = [c(Y, [X], ['refs/heads/feat/x']), c(B, [A], ['HEAD', 'refs/heads/main']), c(X, [A]), c(A, [])]
  const layout = layoutGraph(commits, { repo: 'r' })
  const main = layout.paths.find((path) => path.name === 'main')!
  const feat = layout.paths.find((path) => path.name === 'feat/x')!
  assert.deepEqual(main.rows, [1, 3])
  assert.deepEqual(feat.rows, [0, 2])
  assert.equal(layout.links[0].kind, 'fork')
  assert.deepEqual(layout.links[0].to, { row: 3, col: main.col })
})

test('showing 10 commits and then 100 keeps the first 10 rows, paths, coats and markings', () => {
  const all = history(100)
  assert.equal(all.length, 100)
  const coats = new Map<string, number>()
  const small = layoutGraph(all.slice(0, 10), { repo: 'demo', coats, anchor: all[0].hash })
  const big = layoutGraph(all, { repo: 'demo', coats, anchor: all[0].hash })
  const fresh = layoutGraph(all, { repo: 'demo' })
  assert.deepEqual(big.cells.slice(0, 10), small.cells)
  assert.deepEqual(fresh.cells.slice(0, 10), small.cells)
  for (const path of small.paths) {
    const same = big.paths.find((candidate) => candidate.key === path.key)!
    assert.ok(same, path.key)
    assert.equal(same.col, path.col)
    assert.equal(same.coat, path.coat)
    assert.deepEqual(same.rows.slice(0, path.rows.length), path.rows)
    assert.equal(fresh.paths.find((candidate) => candidate.key === path.key)!.coat, path.coat)
  }
  const before = marksWithin(small, 10)
  const after = marksWithin(big, 10)
  assert.ok(before.size > 0)
  for (const [key, marks] of before) assert.equal(after.get(key), marks, key)
})

test('neighbouring paths never share or nearly share a coat, and coats are reused past six', () => {
  const layout = layoutGraph(history(160, 3), { repo: 'demo' })
  assert.ok(layout.paths.length > COATS.length, `only ${layout.paths.length} paths`)
  for (const a of layout.paths) {
    for (const b of layout.paths) {
      if (Math.abs(a.col - b.col) !== 1) continue
      const sa = armSpan(a, layout)
      const sb = armSpan(b, layout)
      if (sa.top > sb.bottom || sb.top > sa.bottom) continue
      assert.ok(!coatsClash(a.coat, b.coat), `${a.key} next to ${b.key}`)
    }
  }
})

test('a short branch beside a white arm is not given a cream coat', () => {
  // The shape first seen in Orca: a long white line with a one-commit branch forking off below it.
  // Both branch names hash to white, and a calico arm one commit long showed no patch.
  const repo = '440770a2-6734-4083-a959-daa17784eaaf'
  const commits = [
    c(h(5), [h(4)], ['HEAD', 'refs/heads/codex/pawprint-cat-graph']),
    c(h(4), [h(2)]),
    c(h(3), [h(2)], ['refs/heads/codex/pawprint-claude-jump']),
    c(h(2), [h(1)], ['refs/heads/main']),
    c(h(1), [])
  ]
  const layout = layoutGraph(commits, { repo })
  const [line, short] = layout.paths
  assert.equal(COATS[line.coat].id, 'white')
  assert.equal(short.col, line.col + 1)
  assert.ok(!['white', 'tuxedo', 'calico'].includes(COATS[short.coat].id), COATS[short.coat].id)
})

test('a remembered coat wins over the usual choice', () => {
  const commits = [c(h(2), [h(1)], ['refs/heads/main']), c(h(1), [])]
  const coats = new Map([['r\u0000refs/heads/main', 5]])
  assert.equal(layoutGraph(commits, { repo: 'r', coats }).paths[0].coat, 5)
  const chosen = new Map<string, number>()
  layoutGraph(commits, { repo: 'other', coats: chosen })
  assert.deepEqual([...chosen], [['other\u0000refs/heads/main', 0]])
})

test('markings are the same for the same path and segment, and plain coats have none', () => {
  for (let coat = 0; coat < COATS.length; coat++) {
    assert.deepEqual(segmentMarks(coat, 'k', 4), segmentMarks(coat, 'k', 4))
  }
  assert.deepEqual(segmentMarks(2, 'k', 4), [])
  assert.deepEqual(segmentMarks(3, 'k', 4), [])
  const ginger = Array.from({ length: 8 }, (_, segment) => JSON.stringify(segmentMarks(0, 'k', segment)))
  assert.ok(new Set(ginger).size > 4)
  const calicoColors = new Set(Array.from({ length: 12 }, (_, segment) => segmentMarks(5, 'k', segment).map((mark) => mark.color)).flat())
  assert.deepEqual([...calicoColors].sort(), ['#6B6466', '#C68E62'])
})

test('new commits above an anchor keep the markings of the commits already shown', () => {
  const older = history(60, 11)
  const tip = older.find((commit) => commit.refs.includes('refs/heads/main'))!
  const moved = older.map((commit) =>
    commit === tip ? { ...commit, refs: commit.refs.filter((ref) => ref !== 'HEAD' && ref !== 'refs/heads/main') } : commit
  )
  const newer = [
    c(h(903), [h(902)], ['HEAD', 'refs/heads/main']),
    c(h(902), [h(901)]),
    c(h(901), [tip.hash]),
    ...moved
  ]
  const anchor = older[0].hash
  const before = layoutGraph(older, { repo: 'demo', anchor })
  const after = layoutGraph(newer, { repo: 'demo', anchor })
  assert.equal(after.originRow, 3)
  const marks = (layout: GitLayout) => {
    const main = layout.paths.find((path) => path.name === 'main')!
    return armSegments(main, layout).map(({ segment }) => `${segment}:${JSON.stringify(segmentMarks(main.coat, main.key, segment))}`)
  }
  const a = marks(before)
  const b = marks(after)
  assert.ok(b.length > a.length)
  // The newer layout adds segments above; the ones already drawn stay as they were.
  for (const segment of a.slice(1)) assert.ok(b.includes(segment), segment)
})
