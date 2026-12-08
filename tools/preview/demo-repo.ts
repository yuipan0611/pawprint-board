// Builds a throwaway Git repository with a made-up shop project's history for the preview: work on
// main, feature branches, merges, merged branches deleted and two branches still open. Same
// history every run (fixed seed, names and dates).
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const AUTHORS = ['Mia', 'Kai', 'Ren', 'Lin']
const WORK = [
  'Add checkout UI', 'Update payment flow', 'Fix API limits', 'Validate CSV', 'Review defaults', 'Tidy styles',
  'Add rate-limit budget', 'Write checkout tests', 'Rename columns', 'Handle empty cart', 'Cache price lookups',
  'Explain export options', 'Fix totals rounding', 'Add retry to webhooks', 'Polish empty states', 'Split order service'
]
const FEATURES = ['feat/export', 'fix/columns', 'docs', 'feat/coupons', 'fix/rounding', 'feat/search', 'release']

export function makeDemoRepo(commits = 140): string {
  const dir = mkdtempSync(join(tmpdir(), 'pawprint-demo-'))
  let clock = Math.floor(Date.UTC(2026, 10, 2, 9) / 1000)
  let seed = 20261208
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]
  const git = (args: string[], author = 'Mia') => {
    clock += 2400 + Math.floor(next() * 9000)
    const date = `${clock} +0800`
    return String(
      execFileSync('git', ['-c', `user.name=${author}`, '-c', `user.email=${author.toLowerCase()}@example.com`,
        '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'init.defaultBranch=main', ...args], {
        cwd: dir,
        env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }
      })
    )
  }
  const commit = (subject: string) => git(['commit', '-q', '--allow-empty', '-m', subject], pick(AUTHORS))
  git(['init', '-q'])
  commit('Start checkout')
  let made = 1
  const open: { name: string; commits: number }[] = []
  let started = 0
  while (made < commits - 6) {
    const roll = next()
    const ready = open.filter((branch) => branch.commits >= 2)
    if (roll < 0.16 && open.length < 4) {
      const round = Math.floor(started / FEATURES.length)
      const name = FEATURES[started++ % FEATURES.length] + (round ? `-${round + 1}` : '')
      git(['branch', name, 'main'])
      open.push({ name, commits: 0 })
    } else if (roll < 0.3 && ready.length) {
      const branch = pick(ready)
      git(['checkout', '-q', 'main'])
      git(['merge', '-q', '--no-ff', '--no-edit', '-m', `Merge ${branch.name}`, branch.name], pick(AUTHORS))
      made++
      branch.commits = 0
      if (next() < 0.7) {
        git(['branch', '-q', '-D', branch.name])
        open.splice(open.indexOf(branch), 1)
      }
    } else {
      const branch = next() < 0.35 || !open.length ? undefined : pick(open)
      git(['checkout', '-q', branch?.name ?? 'main'])
      commit(pick(WORK))
      made++
      if (branch) branch.commits++
    }
  }
  // Two branches still in progress at the top, like the board's worktree cards.
  for (const name of ['fix/api-rate-limits', 'feat/checkout-redesign']) {
    git(['checkout', '-q', '-b', name, 'main'])
    commit(name === 'fix/api-rate-limits' ? 'Fix API limits' : 'Add checkout UI')
    commit(name === 'fix/api-rate-limits' ? 'Add rate-limit budget' : 'Update payment flow')
  }
  git(['checkout', '-q', 'main'])
  commit('Review defaults')
  return dir
}
