import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as worker from './main'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { parseLog, parseRefs } from './git'

const list = {
  workspaces: [
    { id: 'ws-1', kind: 'worktree', name: 'checkout', project: 'shop', projectId: 'p1', path: '/private/path', branch: 'feat/checkout', hostId: 'local' },
    { id: 'ws-2', kind: 'folder', name: 'notes', project: null, projectId: null, path: '/private/notes', branch: null, hostId: null }
  ],
  truncated: false
}

test('lists only Git worktrees, without their paths', async () => {
  const running = await mountWorker(worker, { host: mockHost({ results: { 'workspace.list': list } }) })
  const result = (await running.request('worktrees.list')) as { worktrees: Record<string, unknown>[] }
  assert.deepEqual(result.worktrees, [
    { id: 'ws-1', name: 'checkout', branch: 'feat/checkout', project: 'shop', hostId: 'local' }
  ])
  assert.ok(!JSON.stringify(result).includes('/private'))
  assert.equal(running.refusals.length, 0)
})

test('opens the requested workspace and refuses a missing id', async () => {
  const host = mockHost({ results: { 'workspace.open': { opened: true } } })
  const running = await mountWorker(worker, { host })
  assert.deepEqual(await running.request('worktree.open', { workspaceId: 'ws-1' }), { opened: true })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'ws-1' }])
  await assert.rejects(running.request('worktree.open', { workspaceId: '' }))
})

// ---- Git history ---------------------------------------------------------------------------------

/** A throwaway repo: main with two commits, `feat` branched off and merged back, then one more. */
function makeRepo(): string {
  const dir = mkdtempSync(`${tmpdir()}/pawprint-git-`)
  const git = (...args: string[]) =>
    String(execFileSync('git', ['-c', 'user.name=Mia', '-c', 'user.email=mia@example.com', '-c', 'commit.gpgsign=false',
      '-c', 'core.hooksPath=/dev/null', '-c', 'init.defaultBranch=main', ...args], { cwd: dir }))
  git('init', '-q')
  git('commit', '-q', '--allow-empty', '-m', 'Start checkout')
  git('commit', '-q', '--allow-empty', '-m', 'Add checkout UI')
  git('checkout', '-q', '-b', 'feat/pay')
  git('commit', '-q', '--allow-empty', '-m', 'Update payment flow')
  git('checkout', '-q', 'main')
  git('commit', '-q', '--allow-empty', '-m', 'Fix API limits')
  git('merge', '-q', '--no-ff', '--no-edit', '-m', 'Merge payment', 'feat/pay')
  git('tag', 'v1')
  return dir
}

function gitHost(dir: string, extra: Record<string, unknown> = {}) {
  return mockHost({
    results: {
      'project.list': {
        projects: [
          { id: 'p-shop', name: 'shop', kind: 'git', hostId: 'local', path: dir },
          { id: 'p-notes', name: 'notes', kind: 'folder', hostId: 'local', path: '/private/notes' },
          { id: 'p-remote', name: 'server', kind: 'git', hostId: 'ssh:box', path: '/srv/private' }
        ],
        truncated: false
      },
      ...extra
    }
  })
}

test('parses git log records and their refs', () => {
  assert.deepEqual(parseRefs('HEAD -> refs/heads/main, tag: refs/tags/v1, refs/remotes/origin/main'), [
    'HEAD', 'refs/heads/main', 'refs/tags/v1', 'refs/remotes/origin/main'
  ])
  const a = 'a'.repeat(40)
  const b = 'b'.repeat(40)
  const text = `${a}\x1f${b}\x1fHEAD -> refs/heads/main\x1fMia\x1f1700000000\x1fFix: a\x1fb\x1e\n${b}\x1f\x1f\x1fMia\x1f1690000000\x1fStart\x1e\n`
  assert.deepEqual(parseLog(text), [
    { hash: a, parents: [b], refs: ['HEAD', 'refs/heads/main'], author: 'Mia', time: 1700000000, subject: 'Fix: a b' },
    { hash: b, parents: [], refs: [], author: 'Mia', time: 1690000000, subject: 'Start' }
  ])
})

test('lists only local Git projects, without their paths', async () => {
  const dir = makeRepo()
  try {
    const running = await mountWorker(worker, { host: gitHost(dir) })
    const result = await running.request('git.projects')
    assert.deepEqual(result, { projects: [{ id: 'p-shop', name: 'shop' }], truncated: false })
    assert.equal(running.refusals.length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reads local branch history in pages, without the repo path', async () => {
  const dir = makeRepo()
  try {
    const running = await mountWorker(worker, { host: gitHost(dir) })
    type History = { commits: { subject: string; parents: string[]; refs: string[]; author: string }[]; hasMore: boolean }
    const all = (await running.request('git.history', { projectId: 'p-shop' })) as History
    assert.deepEqual(all.commits.map((commit) => commit.subject), [
      'Merge payment', 'Update payment flow', 'Fix API limits', 'Add checkout UI', 'Start checkout'
    ])
    assert.equal(all.hasMore, false)
    assert.equal(all.commits[0].parents.length, 2)
    assert.ok(all.commits[0].refs.includes('refs/heads/main'))
    assert.ok(all.commits[0].refs.includes('refs/tags/v1'))
    assert.ok(all.commits[1].refs.includes('refs/heads/feat/pay'))
    assert.equal(all.commits[0].author, 'Mia')
    assert.ok(!JSON.stringify(all).includes(dir))
    assert.ok(!JSON.stringify(all).includes('mia@example.com'))

    const first = (await running.request('git.history', { projectId: 'p-shop', limit: 2 })) as History
    const rest = (await running.request('git.history', { projectId: 'p-shop', skip: 2, limit: 10 })) as History
    assert.equal(first.hasMore, true)
    assert.equal(rest.hasMore, false)
    assert.deepEqual([...first.commits, ...rest.commits], all.commits)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('refuses unknown, remote and malformed history requests', async () => {
  const dir = makeRepo()
  try {
    const running = await mountWorker(worker, { host: gitHost(dir) })
    await assert.rejects(running.request('git.history', { projectId: '' }))
    await assert.rejects(running.request('git.history', { projectId: 'p-remote' }))
    await assert.rejects(running.request('git.history', { projectId: 'p-notes' }))
    await assert.rejects(running.request('git.history', { projectId: 'p-shop', limit: 0 }))
    await assert.rejects(running.request('git.history', { projectId: 'p-shop', skip: -1 }))
    await assert.rejects(running.request('git.history', { projectId: 'p-shop', limit: 501 }))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an empty repository has no history', async () => {
  const dir = mkdtempSync(`${tmpdir()}/pawprint-git-`)
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir })
    const running = await mountWorker(worker, { host: gitHost(dir) })
    assert.deepEqual(await running.request('git.history', { projectId: 'p-shop' }), { projectId: 'p-shop', commits: [], hasMore: false })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
