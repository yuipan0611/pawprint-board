import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as worker from './main'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { parseLog, parseNameStatus, parseRefs } from './git'
import type { GitCommit } from '../editor/protocol'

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
    type History = { commits: GitCommit[]; hasMore: boolean; version: string }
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
    const rest = (await running.request('git.history', { projectId: 'p-shop', skip: 2, limit: 10, version: first.version })) as History
    assert.equal(first.hasMore, true)
    assert.equal(rest.hasMore, false)
    assert.deepEqual([...first.commits, ...rest.commits], all.commits)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('requires a reload when a branch moves between history pages', async () => {
  const dir = makeRepo()
  try {
    const running = await mountWorker(worker, { host: gitHost(dir) })
    const projectId = 'p-shop'
    const first = (await running.request('git.history', { projectId, limit: 2 })) as { version: string }
    execFileSync('git', ['-c', 'user.name=Mia', '-c', 'user.email=mia@example.com', '-c', 'commit.gpgsign=false',
      '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', 'New commit'], { cwd: dir })
    await assert.rejects(
      running.request('git.history', { projectId, skip: 2, limit: 2, version: first.version }),
      /Git history changed/
    )
    const refreshed = (await running.request('git.history', { projectId, limit: 2 })) as { version: string; commits: GitCommit[] }
    assert.ok(refreshed.version !== first.version)
    assert.equal(refreshed.commits[0].subject, 'New commit')
    const next = (await running.request('git.history', { projectId, skip: 2, limit: 2, version: refreshed.version })) as { commits: GitCommit[] }
    assert.deepEqual(next.commits.map((commit) => commit.subject), ['Update payment flow', 'Fix API limits'])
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
    await assert.rejects(running.request('git.history', { projectId: 'p-shop', skip: 2 }))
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
    const result = (await running.request('git.history', { projectId: 'p-shop' })) as { projectId: string; commits: GitCommit[]; hasMore: boolean; version: string }
    assert.equal(result.projectId, 'p-shop')
    assert.deepEqual(result.commits, [])
    assert.equal(result.hasMore, false)
    assert.ok(/^[0-9a-f]{64}$/.test(result.version))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---- Commit details ------------------------------------------------------------------------------

/** A repo with files: a first commit with a body, a rename on a branch, a commit on main, a merge. */
function makeFileRepo(): { dir: string; hashes: Record<string, string> } {
  const dir = mkdtempSync(`${tmpdir()}/pawprint-git-`)
  const git = (...args: string[]) =>
    String(execFileSync('git', ['-c', 'user.name=Mia', '-c', 'user.email=mia@example.com', '-c', 'commit.gpgsign=false',
      '-c', 'core.hooksPath=/dev/null', '-c', 'init.defaultBranch=main', ...args], { cwd: dir })).trim()
  const write = (name: string, text: string) => execFileSync('sh', ['-c', 'mkdir -p "$(dirname "$1")" && printf %s "$2" > "$1"', 'sh', name, text], { cwd: dir })
  git('init', '-q')
  write('readme.md', 'hello')
  write('src 頁/cart.ts', 'export {}')
  git('add', '-A')
  git('commit', '-q', '-m', 'Start checkout', '-m', 'Why: the shop needs a cart.\nSecond line.')
  const start = git('rev-parse', 'HEAD')
  git('checkout', '-q', '-b', 'feat/rename')
  git('mv', 'readme.md', 'guide.md')
  write('src 頁/cart.ts', 'export const cart = 1')
  git('commit', '-q', '-am', 'Rename the guide')
  const rename = git('rev-parse', 'HEAD')
  git('checkout', '-q', 'main')
  write('pay.ts', 'pay')
  git('add', 'pay.ts')
  git('commit', '-q', '-m', 'Add payment')
  git('merge', '-q', '--no-ff', '--no-edit', '-m', 'Merge the guide', 'feat/rename')
  const merge = git('rev-parse', 'HEAD')
  return { dir, hashes: { start, rename, merge } }
}

test('parses changed files, including renames and spaces', () => {
  assert.deepEqual(parseNameStatus('R100\0a.txt\0b.txt\0M\0src 頁/x.ts\0A\0new.md\0D\0old.md\0'), [
    { status: 'R', path: 'b.txt', from: 'a.txt' },
    { status: 'M', path: 'src 頁/x.ts' },
    { status: 'A', path: 'new.md' },
    { status: 'D', path: 'old.md' }
  ])
  assert.deepEqual(parseNameStatus(''), [])
})

test('reads a commit body and its changed files, without the repo path or email', async () => {
  const { dir, hashes } = makeFileRepo()
  try {
    const running = await mountWorker(worker, { host: gitHost(dir) })
    type Detail = { hash: string; body: string; files: { status: string; path: string; from?: string }[]; filesTotal: number }
    const start = (await running.request('git.commit', { projectId: 'p-shop', hash: hashes.start })) as Detail
    assert.equal(start.body, 'Why: the shop needs a cart.\nSecond line.')
    assert.deepEqual(start.files, [{ status: 'A', path: 'readme.md' }, { status: 'A', path: 'src 頁/cart.ts' }])
    assert.equal(start.filesTotal, 2)

    const rename = (await running.request('git.commit', { projectId: 'p-shop', hash: hashes.rename })) as Detail
    assert.equal(rename.body, '')
    assert.deepEqual(rename.files, [
      { status: 'R', path: 'guide.md', from: 'readme.md' },
      { status: 'M', path: 'src 頁/cart.ts' }
    ])

    // A merge shows what it brought into the line it was merged into.
    const merge = (await running.request('git.commit', { projectId: 'p-shop', hash: hashes.merge })) as Detail
    assert.deepEqual(merge.files.map((file) => file.path), ['guide.md', 'src 頁/cart.ts'])

    const text = JSON.stringify([start, rename, merge])
    assert.ok(!text.includes(dir))
    assert.ok(!text.includes('mia@example.com'))
    assert.equal(running.refusals.length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('refuses malformed, unknown and remote commit requests', async () => {
  const { dir, hashes } = makeFileRepo()
  try {
    const running = await mountWorker(worker, { host: gitHost(dir) })
    await assert.rejects(running.request('git.commit', { projectId: 'p-shop', hash: hashes.start.slice(0, 7) }))
    await assert.rejects(running.request('git.commit', { projectId: 'p-shop', hash: '--output=/tmp/x' }))
    await assert.rejects(running.request('git.commit', { projectId: 'p-shop', hash: 'f'.repeat(40) }))
    await assert.rejects(running.request('git.commit', { projectId: 'p-remote', hash: hashes.start }))
    await assert.rejects(running.request('git.commit', { projectId: '', hash: hashes.start }))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Fetch, fast-forward Pull and single-branch Push operate on the registered project', async () => {
  const dir = makeRepo()
  const peers = mkdtempSync(tmpdir() + '/pawprint-peers-')
  const remote = peers + '/practice.git'
  const peer = peers + '/peer'
  const git = (cwd: string, ...args: string[]) => String(execFileSync('git', ['-c', 'user.name=Demo',
    '-c', 'user.email=example@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd })).trim()
  try {
    git(peers, 'clone', '--bare', dir, remote)
    git(dir, 'remote', 'add', 'origin', remote)
    git(dir, 'fetch', 'origin')
    git(dir, 'branch', '--set-upstream-to=origin/main', 'main')
    git(peers, 'clone', remote, peer)
    git(peer, 'commit', '--allow-empty', '-m', 'Incoming')
    git(peer, 'push', 'origin', 'main')
    const running = await mountWorker(worker, { host: gitHost(dir) })
    const projectId = 'p-shop'
    const { target } = await running.request('git.controls', { projectId }) as import('../editor/protocol').GitControls
    const run = (action: import('../editor/protocol').RemoteAction) => running.request('git.action', { projectId, action, target })
    const current = git(dir, 'rev-parse', 'HEAD')
    assert.deepEqual(await run('fetch'), { status: 'done' })
    assert.equal(git(dir, 'rev-parse', 'HEAD'), current)
    assert.equal(git(dir, 'rev-parse', 'origin/main'), git(peer, 'rev-parse', 'HEAD'))
    const history = async (scope: string) => (await running.request('git.history', { projectId, scope }) as { commits: GitCommit[] }).commits
    assert.equal((await history('auto'))[0].subject, 'Incoming')
    assert.equal((await history('refs/heads/main'))[0].hash, current)
    assert.equal((await history('current'))[0].hash, current)
    assert.ok((await history('all')).length > 0)
    await assert.rejects(history('--all'))
    await assert.rejects(running.request('git.action', { projectId: 'p-remote', action: 'push', target }))
    // @ts-expect-error requests received at runtime must also reject unrecognized actions
    await assert.rejects(run('reset'))
    const pending = dir + '/local.txt'
    writeFileSync(pending, 'Uncommitted')
    assert.deepEqual(await run('pull'), { status: 'dirty' })
    assert.equal(git(dir, 'rev-parse', 'HEAD'), current)
    rmSync(pending)
    assert.deepEqual(await run('pull'), { status: 'done' })
    assert.deepEqual(await run('pull'), { status: 'unchanged' })
    git(dir, 'commit', '--allow-empty', '-m', 'Outgoing')
    assert.deepEqual(await run('push'), { status: 'done' })
    assert.equal(git(remote, 'rev-parse', 'refs/heads/main'), git(dir, 'rev-parse', 'HEAD'))
    assert.deepEqual(await run('push'), { status: 'unchanged' })
    git(peer, 'pull', '--ff-only')
    git(peer, 'commit', '--allow-empty', '-m', 'New remote change')
    git(peer, 'push', 'origin', 'main')
    git(dir, 'commit', '--allow-empty', '-m', 'Different local change')
    const before = git(dir, 'rev-parse', 'HEAD')
    assert.deepEqual(await run('pull'), { status: 'diverged' })
    assert.deepEqual(await run('push'), { status: 'diverged' })
    assert.equal(git(dir, 'rev-parse', 'HEAD'), before)
    assert.equal(git(remote, 'rev-parse', 'refs/heads/main'), git(peer, 'rev-parse', 'HEAD'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(peers, { recursive: true, force: true })
  }
})

test('Push respects the configured destination before publishing to a tracked branch', async () => {
  const dir = makeRepo()
  const peers = mkdtempSync(tmpdir() + '/pawprint-push-targets-')
  const origin = peers + '/origin.git'
  const fork = peers + '/fork.git'
  const git = (...args: string[]) => String(execFileSync('git', args, { cwd: dir })).trim()
  try {
    for (const [name, remote] of [['origin', origin], ['fork', fork]]) {
      git('clone', '--bare', dir, remote)
      git('remote', 'add', name, remote)
      git('fetch', name)
    }
    git('config', 'push.default', 'simple')
    git('branch', '--set-upstream-to=origin/main', 'main')
    const original = git('rev-parse', 'main')
    const running = await mountWorker(worker, { host: gitHost(dir) })
    const projectId = 'p-shop'
    async function expectRefusal() {
      const { target } = await running.request('git.controls', { projectId }) as import('../editor/protocol').GitControls
      assert.deepEqual(await running.request('git.action', { projectId, action: 'push', target }), { status: 'pushMismatch' })
      assert.equal(git('--git-dir', origin, 'rev-parse', 'main'), original)
      assert.equal(git('--git-dir', fork, 'rev-parse', 'main'), original)
    }
    git('checkout', '-b', 'topic', '--track', 'origin/main')
    git('-c', 'user.name=Demo', '-c', 'user.email=example@localhost', '-c', 'commit.gpgsign=false',
      '-c', 'core.hooksPath=/dev/null', 'commit', '--allow-empty', '-m', 'Unpublished change')
    await expectRefusal()
    git('checkout', 'main')
    git('merge', '--ff-only', 'topic')
    git('config', 'branch.main.pushRemote', 'fork')
    await expectRefusal()
    git('config', '--unset', 'branch.main.pushRemote')
    git('config', 'remote.origin.push', 'HEAD:refs/for/main')
    await expectRefusal()
    assert.equal(git('--git-dir', origin, 'for-each-ref', 'refs/for'), '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(peers, { recursive: true, force: true })
  }
})
