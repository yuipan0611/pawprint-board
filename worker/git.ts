// Reads a project's local branch history and one commit's details with the `git` command.
// Read-only Git commands with fixed arguments, no shell, no pager, signatures off.
// Nothing here returns the repository's path or an email address.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import type { GitCommit, GitCommitDetail, GitFileChange } from '../editor/protocol'

const FIELD = '\x1f'
const RECORD = '\x1e'
const FORMAT = '%H%x1f%P%x1f%D%x1f%an%x1f%at%x1f%s%x1e'
export const MAX_LIMIT = 500
/** Changed files returned for one commit; `filesTotal` still counts them all. */
export const MAX_FILES = 300
/** Characters of a commit message body returned. */
export const MAX_BODY = 8000
const TIMEOUT_MS = 10_000

function historyChanged(): Error {
  return Object.assign(new Error('Git history changed. Reload before loading earlier commits.'), { code: 'conflict' })
}

async function historyVersion(repoPath: string, signal?: AbortSignal): Promise<string> {
  // Branch tips determine the traversal. Tags and the checked-out branch also affect the labels.
  const refs = await runGit(
    repoPath,
    ['for-each-ref', '--sort=refname', '--format=%(objectname) %(refname) %(HEAD)', 'refs/heads', 'refs/tags', 'refs/replace'],
    signal,
    'Git could not read this project.'
  )
  return createHash('sha256').update(refs).digest('hex')
}

export function logArgs(skip: number, limit: number): string[] {
  return [
    '-c', 'log.showSignature=false',
    '-c', 'core.quotePath=false',
    'log', '--branches', '--topo-order', '--decorate=full', '--no-color',
    `--format=${FORMAT}`, `--skip=${skip}`, `--max-count=${limit + 1}`
  ]
}

/** `HEAD -> refs/heads/main, tag: refs/tags/v1` → `['HEAD', 'refs/heads/main', 'refs/tags/v1']`. */
export function parseRefs(decoration: string): string[] {
  const refs: string[] = []
  for (const part of decoration.split(', ')) {
    const text = part.trim()
    if (!text) continue
    if (text.startsWith('HEAD -> ')) refs.push('HEAD', text.slice(8))
    else if (text.startsWith('tag: ')) refs.push(text.slice(5))
    else refs.push(text)
  }
  return refs
}

export function parseLog(output: string): GitCommit[] {
  const commits: GitCommit[] = []
  for (const record of output.split(RECORD)) {
    const fields = record.replace(/^\n/, '').split(FIELD)
    if (fields.length < 6 || !/^[0-9a-f]{40,64}$/.test(fields[0])) continue
    commits.push({
      hash: fields[0],
      parents: fields[1] ? fields[1].split(' ') : [],
      refs: parseRefs(fields[2]),
      author: fields[3],
      time: Number(fields[4]) || 0,
      subject: fields.slice(5).join(' ')
    })
  }
  return commits
}

/** A full commit hash: SHA-1 or SHA-256. */
export function isCommitHash(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value)
}

/** `git diff-tree -z --name-status` output → changes. Renames and copies carry the old path. */
export function parseNameStatus(output: string): GitFileChange[] {
  const parts = output.split('\0')
  const files: GitFileChange[] = []
  for (let i = 0; i < parts.length; i++) {
    const token = parts[i]
    if (!/^[ACDMRTUX][0-9]*$/.test(token)) continue
    const status = token[0] as GitFileChange['status']
    if (status === 'R' || status === 'C') {
      const from = parts[i + 1]
      const path = parts[i + 2]
      if (from === undefined || path === undefined) break
      files.push({ status, path, from })
      i += 2
    } else {
      const path = parts[i + 1]
      if (path === undefined) break
      files.push({ status, path })
      i += 1
    }
  }
  return files
}

function runGit(repoPath: string, args: string[], signal: AbortSignal | undefined, failure: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      {
        cwd: repoPath,
        signal,
        timeout: TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }
      },
      (error, stdout) => {
        if (error) {
          const missing = (error as { code?: unknown }).code === 'ENOENT'
          const message = missing ? 'Git is not installed or not on PATH.' : failure
          reject(Object.assign(new Error(message), { code: missing ? 'unavailable' : 'action_failed' }))
          return
        }
        resolve(String(stdout))
      }
    )
  })
}

export async function readHistory(
  repoPath: string,
  options: { skip: number; limit: number; version?: string; signal?: AbortSignal }
): Promise<{ commits: GitCommit[]; hasMore: boolean; version: string }> {
  const { skip, limit, version, signal } = options
  const before = await historyVersion(repoPath, signal)
  if (version !== undefined && before !== version) throw historyChanged()
  const commits = parseLog(await runGit(repoPath, logArgs(skip, limit), signal, 'Git could not read this project.'))
  if (await historyVersion(repoPath, signal) !== before) throw historyChanged()
  return { commits: commits.slice(0, limit), hasMore: commits.length > limit, version: before }
}

/**
 * One commit's message body and the files it changed. A merge is compared with its first parent,
 * the line it was merged into; the first commit is compared with an empty tree.
 */
export async function readCommit(
  repoPath: string,
  hash: string,
  options: { signal?: AbortSignal } = {}
): Promise<Omit<GitCommitDetail, 'projectId'>> {
  if (!isCommitHash(hash)) throw Object.assign(new Error('hash must be a full commit hash'), { code: 'invalid_params' })
  const failure = 'Git could not read that commit.'
  const head = await runGit(
    repoPath,
    ['-c', 'log.showSignature=false', 'log', '-1', '--no-color', '--format=%P%x00%b', hash, '--'],
    options.signal,
    failure
  )
  const split = head.indexOf('\0')
  const parents = (split < 0 ? head : head.slice(0, split)).trim().split(' ').filter(Boolean)
  const body = split < 0 ? '' : head.slice(split + 1).replace(/\s+$/, '')
  const diff = await runGit(
    repoPath,
    parents.length
      ? ['-c', 'core.quotePath=false', 'diff-tree', '-r', '-z', '-M', '--no-color', '--name-status', parents[0], hash]
      : ['-c', 'core.quotePath=false', 'diff-tree', '-r', '-z', '-M', '--no-color', '--name-status', '--no-commit-id', '--root', hash],
    options.signal,
    failure
  )
  const files = parseNameStatus(diff)
  return {
    hash,
    body: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}…` : body,
    files: files.slice(0, MAX_FILES),
    filesTotal: files.length
  }
}
