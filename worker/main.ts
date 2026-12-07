// The worker only exists because `workspace.list` and `workspace.open` are worker-only host
// methods. It reads the worktree list and opens one workspace; it touches nothing else.
import type { OrcaWorkerApi } from 'orca/worker'
import type { WorktreeRow } from '../editor/protocol'

export default function activate(orca: OrcaWorkerApi) {
  orca.panels.handle('worktrees.list', async () => {
    const result = await orca.host.call('workspace.list')
    const worktrees: WorktreeRow[] = result.workspaces
      .filter((workspace) => workspace.kind === 'worktree')
      .map((workspace) => ({
        id: workspace.id,
        name: workspace.name,
        branch: workspace.branch,
        project: workspace.project ?? null,
        hostId: workspace.hostId
      }))
    return { worktrees, truncated: result.truncated }
  })

  orca.panels.handle('worktree.open', async (input) => {
    const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId : ''
    if (!workspaceId) {
      throw Object.assign(new Error('workspaceId is required'), { code: 'invalid_params' })
    }
    await orca.host.call('workspace.open', { workspaceId })
    return { opened: true }
  })
}
