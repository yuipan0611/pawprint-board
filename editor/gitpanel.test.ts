import { assert, test } from 'orca/testing'
import type { GitCommit } from './protocol'
import { commitRefs, refGroups } from './git-refs'
import { layoutGraph } from './gitgraph'
import { DENSE_COLUMNS, graphMarkup } from './gitpanel'

const h = (n: number) => n.toString(16).padStart(40, '0')

/** `count` branches side by side, each two commits above a shared first commit. */
function parallel(count: number): GitCommit[] {
  const commits: GitCommit[] = []
  for (let depth = 0; depth < 2; depth++) {
    for (let branch = 0; branch < count; branch++) {
      const n = 100 + branch * 10 + (2 - depth)
      commits.push({
        hash: h(n), parents: [depth === 1 ? h(1) : h(n - 1)], refs: depth === 0 ? [`refs/heads/b${branch}`] : [],
        subject: `b${branch}`, author: 'Mia', time: 0
      })
    }
  }
  commits.push({ hash: h(1), parents: [], refs: [], subject: 'start', author: 'Mia', time: 0 })
  return commits
}

test('a dense graph is drawn flat: no grain or pencil filters, smaller dots, same coats and markings', () => {
  const layout = layoutGraph(parallel(DENSE_COLUMNS), { repo: 'r' })
  assert.equal(layout.columns, DENSE_COLUMNS)
  const detailed = graphMarkup(layout)
  const dense = graphMarkup(layout, { dense: true })
  assert.ok(detailed.includes('filter="url(#pbg-pencil)"') && detailed.includes('filter="url(#pbg-grain)"'))
  assert.ok(!dense.includes('filter="url(#'))
  assert.ok(dense.includes('r="3.6"') && !dense.includes('r="4.6"'))
  const fills = (markup: string) => markup.match(/fill="#[0-9A-Fa-f]{6}"/g)?.join()
  assert.equal(fills(dense), fills(detailed))
})

test('the picked commit gets a ring and other paths dim', () => {
  const layout = layoutGraph(parallel(3), { repo: 'r' })
  const markup = graphMarkup(layout, { path: 1, row: 4 })
  assert.equal(markup.match(/class="dot[^"]* on"/g)?.length, 1)
  assert.ok(markup.includes('data-row="4" cx'))
  assert.ok(/class="dot on" data-row="4"/.test(markup))
  assert.equal(markup.match(/class="arm dim"/g)?.length, 2)
  assert.equal(markup.match(/class="paw on"/g)?.length, 1)
})


test('ref badges distinguish the checkout, its tracking ref, other branches and tags on the same commit', () => {
  const commit = { ...parallel(1)[0], refs: ['HEAD', 'refs/heads/topic', 'refs/heads/origin/main',
    'refs/remotes/mirror/feature', 'refs/remotes/origin/main', 'refs/remotes/origin/dev', 'refs/remotes/origin/HEAD', 'refs/tags/v1'] }
  const controls = { head: 'refs/heads/topic', headHash: commit.hash, upstream: 'refs/remotes/mirror/feature',
    target: { branch: 'refs/heads/topic', remote: 'mirror', mergeRef: 'refs/heads/feature' }, refs: [] }
  const groups = refGroups(commitRefs(commit, controls))
  assert.deepEqual(groups.map(group => [group[0].kind, group[0].icon, group.map(ref => ref.name)]), [
    ['current', 'locate', ['topic']], ['upstream', 'cloud', ['mirror/feature']], ['local', 'branches', ['origin/main']],
    ['remote', 'cloud', ['origin/dev', 'origin/main']], ['tag', 'tag', ['v1']]
  ])
  const detached = commitRefs({ ...commit, refs: ['HEAD', 'refs/heads/topic'] }, { ...controls, head: '' })
  assert.deepEqual(detached.map(ref => ref.name), ['HEAD', 'topic'])
  assert.equal(commitRefs({ ...commit, refs: ['refs/remotes/origin/main'] }, controls)[0].icon, 'cloud')
})
