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

/** A file one commit changed, as `git diff-tree --name-status` reports it. Paths are repo-relative. */
export type GitFileChange = {
  /** Added, Copied, Deleted, Modified, Renamed, Type changed, Unmerged or unknown (X). */
  status: 'A' | 'C' | 'D' | 'M' | 'R' | 'T' | 'U' | 'X'
  path: string
  /** The old path of a rename or copy. */
  from?: string
}

/** What the commit details show beyond the history row: the message body and changed files. */
export type GitCommitDetail = {
  projectId: string
  hash: string
  body: string
  /** At most 300 files; `filesTotal` counts them all. */
  files: GitFileChange[]
  filesTotal: number
}

export type RemoteAction = 'fetch' | 'pull' | 'push'
export type GitTarget = { branch: string; remote: string; mergeRef: string }
export type GitControls = { refs: string[]; head: string; target: GitTarget; headHash: string; upstream?: string }
export type ActionStatus = 'done' | 'unchanged' | 'noRemote' | 'noUpstream' | 'pushMismatch' | 'dirty' | 'moved' | 'diverged' | 'busy' | 'failed'

declare module 'orca' {
  interface PluginRequests {
    /** Git worktree workspaces Orca knows, without their paths. */
    'worktrees.list': { output: { worktrees: WorktreeRow[]; truncated: boolean } }
    /** Shows a workspace in Orca, as clicking it in the sidebar does. */
    'worktree.open': { input: { workspaceId: string }; output: { opened: boolean } }
    /** Git projects on this computer, without their paths. */
    'git.projects': { output: { projects: GitProject[]; truncated: boolean } }
    'git.controls': { input: { projectId: string }; output: GitControls }
    'git.action': {
      input: { projectId: string; action: RemoteAction; target: GitTarget }
      output: { status: ActionStatus }
    }
    /** One page in Git's topological order. Send the first page's version when continuing. */
    'git.history': {
      input: { projectId: string; skip?: number; limit?: number; version?: string; scope?: string }
      output: { projectId: string; commits: GitCommit[]; hasMore: boolean; version: string }
    }
    /** One commit's message body and changed files. A merge is compared with its first parent. */
    'git.commit': { input: { projectId: string; hash: string }; output: GitCommitDetail }
  }
}
