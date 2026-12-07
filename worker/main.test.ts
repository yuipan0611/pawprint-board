import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as worker from './main'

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
