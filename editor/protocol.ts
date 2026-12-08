// The editor ↔ worker contract, shared by both sides.

export type WorktreeRow = {
  id: string
  name: string
  branch: string | null
  project: string | null
  hostId: string | null
}

/** A Git project on this computer, without its path. */
export type GitProject = { id: string; name: string }

/** One commit as `git log` reports it. `refs` are full names (`refs/heads/main`, `HEAD`). */
export type GitCommit = {
  hash: string
  parents: string[]
  refs: string[]
  subject: string
  author: string
  /** Unix seconds. */
  time: number
}

declare module 'orca' {
  interface PluginRequests {
    /** Git worktree workspaces Orca knows, without their paths. */
    'worktrees.list': { output: { worktrees: WorktreeRow[]; truncated: boolean } }
    /** Shows a workspace in Orca, as clicking it in the sidebar does. */
    'worktree.open': { input: { workspaceId: string }; output: { opened: boolean } }
    /** Git projects on this computer, without their paths. */
    'git.projects': { output: { projects: GitProject[]; truncated: boolean } }
    /** One page of a project's local branch history, newest first in Git's topological order. */
    'git.history': {
      input: { projectId: string; skip?: number; limit?: number }
      output: { projectId: string; commits: GitCommit[]; hasMore: boolean }
    }
  }
}
