// The worker only exists because some host methods are worker-only and reading Git needs a
// process. It resolves local Orca projects for history and user-initiated Git actions.
// Project paths stay here.
import type { OrcaWorkerApi } from 'orca/worker'
import type { GitProject, WorktreeRow } from '../editor/protocol'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { gitControls, remoteAction, MAX_LIMIT, isCommitHash, readCommit, readHistory } from './git'
import { codexConfigFiles, configDefinesPawmcp, isOnThisComputer, withPawmcp } from './pawmcp-launch'

/** PawMCP in the folder Orca installed or loaded this plugin from. */
const PAWMCP_SCRIPT = fileURLToPath(new URL('../cli/pawmcp.ts', import.meta.url))

/** Whether Codex's own config, the person's or a project's at or above this workspace, already
 *  has a `pawprint` server. Only the server's name is looked at; nothing from the files is kept.
 *  Orca may start Codex with a home of its own (another account); that one is not read. */
async function codexHasOwnPawmcp(workspacePath: string): Promise<boolean> {
  const home = process.env.CODEX_HOME || `${homedir()}/.codex`
  const files = codexConfigFiles(workspacePath, home)
  const texts = await Promise.all(files.map((file) => readFile(file, 'utf8').catch(() => '')))
  return texts.some(configDefinesPawmcp)
}

type LocalProject = GitProject & { path: string }

function invalid(message: string): Error {
  return Object.assign(new Error(message), { code: 'invalid_params' })
}

function wholeNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw invalid(`expected a whole number from ${min} to ${max}`)
  }
  return value
}

/** Git projects on this computer. Hosts before API 1.7 have no `project.list`; there the projects
 *  of the local worktrees stand in. */
async function localGitProjects(orca: OrcaWorkerApi): Promise<{ projects: LocalProject[]; truncated: boolean }> {
  try {
    const result = await orca.host.call('project.list')
    const projects = result.projects
      .filter((project) => project.kind === 'git' && project.hostId === 'local' && !project.hidden)
      .map((project) => ({ id: project.id, name: project.name, path: project.path }))
    return { projects, truncated: result.truncated }
  } catch (error) {
    if ((error as { code?: string }).code !== 'unknown_method') throw error
  }
  const result = await orca.host.call('workspace.list')
  const projects = new Map<string, LocalProject>()
  for (const workspace of result.workspaces) {
    if (workspace.kind !== 'worktree' || !workspace.projectId || projects.has(workspace.projectId)) continue
    if (workspace.hostId !== 'local' && workspace.hostId !== null) continue
    projects.set(workspace.projectId, {
      id: workspace.projectId,
      name: workspace.project ?? workspace.name,
      path: workspace.path
    })
  }
  return { projects: [...projects.values()], truncated: result.truncated }
}

export default function activate(orca: OrcaWorkerApi) {
  // Codex terminals on this computer get PawMCP by its absolute path (why: pawmcp-launch.ts).
  // Decides from the command first, so most launches never wait for the workspace list.
  orca.hooks.on('agent.launch.before', async (event, next) => {
    if (event.agent !== 'codex' || !event.workspaceId) return
    const command = withPawmcp(event.command, PAWMCP_SCRIPT, process.platform)
    if (!command) return
    const { workspaces } = await orca.host.call('workspace.list')
    const workspace = workspaces.find((candidate) => candidate.id === event.workspaceId)
    if (!workspace || !isOnThisComputer(workspace) || (await codexHasOwnPawmcp(workspace.path))) return
    return next({ ...event, command })
  })

  registerBoardRequests(orca)
}

/** Board editor requests, independent of the Codex launch integration. */
export function registerBoardRequests(orca: OrcaWorkerApi) {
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
    if (!workspaceId) throw invalid('workspaceId is required')
    await orca.host.call('workspace.open', { workspaceId })
    return { opened: true }
  })

  orca.panels.handle('git.projects', async () => {
    const { projects, truncated } = await localGitProjects(orca)
    return { projects: projects.map(({ id, name }) => ({ id, name })), truncated }
  })

  async function resolveProject(id: unknown) {
    const project = (await localGitProjects(orca)).projects.find(candidate => candidate.id === id)
    if (!project) throw invalid('no Git project on this computer has that id')
    return project.path
  }

  orca.panels.handle('git.controls', async (input, context) =>
    gitControls(await resolveProject(input?.projectId), context?.signal))

  orca.panels.handle('git.action', async (input, context) => {
    const { action, target } = input ?? {}
    if (!['fetch', 'pull', 'push'].includes(action) || !target) throw invalid('invalid Git action')
    const path = await resolveProject(input.projectId)
    return { status: await remoteAction(path, action, target, context?.signal) }
  })

  orca.panels.handle('git.history', async (input, context) => {
    const projectId = typeof input?.projectId === 'string' ? input.projectId : ''
    if (!projectId) throw invalid('projectId is required')
    const skip = wholeNumber(input?.skip, 0, 1_000_000, 0)
    const limit = wholeNumber(input?.limit, 1, MAX_LIMIT, 60)
    const version = input?.version
    if (skip > 0 && (typeof version !== 'string' || !/^[0-9a-f]{64}$/.test(version))) {
      throw invalid('a history version is required to load earlier commits')
    }
    const { projects } = await localGitProjects(orca)
    const project = projects.find((candidate) => candidate.id === projectId)
    if (!project) throw invalid('no Git project on this computer has that id')
    return { projectId, ...(await readHistory(project.path, { skip, limit, version, scope: input?.scope, signal: context?.signal })) }
  })

  orca.panels.handle('git.commit', async (input, context) => {
    const projectId = typeof input?.projectId === 'string' ? input.projectId : ''
    if (!projectId) throw invalid('projectId is required')
    if (!isCommitHash(input?.hash)) throw invalid('hash must be a full commit hash')
    const project = (await localGitProjects(orca)).projects.find((candidate) => candidate.id === projectId)
    if (!project) throw invalid('no Git project on this computer has that id')
    return { projectId, ...(await readCommit(project.path, input.hash, { signal: context?.signal })) }
  })
}
