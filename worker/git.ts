// Reads a project's local branch history with the `git` command. Read-only: `git log` with fixed
// arguments, no shell, no pager, signatures off. Nothing here returns a path.
import { execFile } from 'node:child_process'
import type { GitCommit } from '../editor/protocol'

const FIELD = '\x1f'
const RECORD = '\x1e'
const FORMAT = '%H%x1f%P%x1f%D%x1f%an%x1f%at%x1f%s%x1e'
export const MAX_LIMIT = 500
const TIMEOUT_MS = 10_000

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

export function readHistory(
  repoPath: string,
  options: { skip: number; limit: number; signal?: AbortSignal }
): Promise<{ commits: GitCommit[]; hasMore: boolean }> {
  const { skip, limit, signal } = options
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      logArgs(skip, limit),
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
          const message = missing ? 'Git is not installed or not on PATH.' : 'Git could not read this project.'
          reject(Object.assign(new Error(message), { code: missing ? 'unavailable' : 'action_failed' }))
          return
        }
        const commits = parseLog(String(stdout))
        resolve({ commits: commits.slice(0, limit), hasMore: commits.length > limit })
      }
    )
  })
}
