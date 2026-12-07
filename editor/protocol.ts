// The editor ↔ worker contract, shared by both sides.

export type WorktreeRow = {
  id: string
  name: string
  branch: string | null
  project: string | null
  hostId: string | null
}

declare module 'orca' {
  interface PluginRequests {
    /** Git worktree workspaces Orca knows, without their paths. */
    'worktrees.list': { output: { worktrees: WorktreeRow[]; truncated: boolean } }
    /** Shows a workspace in Orca, as clicking it in the sidebar does. */
    'worktree.open': { input: { workspaceId: string }; output: { opened: boolean } }
  }
}
