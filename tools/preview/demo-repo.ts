// Builds a throwaway Git repository with a made-up shop project's history for the preview: work on
// main, feature branches, merges, merged branches deleted and two branches still open. Each commit
// changes the files its subject names, some with a message body. Same history every run (fixed
// seed, names and dates).
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const AUTHORS = ['Mia', 'Kai', 'Ren', 'Lin']
const WORK = [
  'Add checkout UI', 'Update payment flow', 'Fix API limits', 'Validate CSV', 'Review defaults', 'Tidy styles',
  'Add rate-limit budget', 'Write checkout tests', 'Rename columns', 'Handle empty cart', 'Cache price lookups',
  'Explain export options', 'Fix totals rounding', 'Add retry to webhooks', 'Polish empty states', 'Split order service'
]
const FEATURES = ['feat/export', 'fix/columns', 'docs', 'feat/coupons', 'fix/rounding', 'feat/search', 'release']
/** The files each kind of work changes on main. A branch changes files of the same name in its own folder. */
const FILES: Record<string, string[]> = {
  'Start checkout': ['README.md', 'package.json', 'src/checkout/index.ts'],
  'Add checkout UI': ['src/checkout/CheckoutPage.tsx', 'src/checkout/checkout.css'],
  'Update payment flow': ['src/payment/flow.ts'],
  'Fix API limits': ['src/api/limits.ts'],
  'Validate CSV': ['src/import/csv.ts', 'test/csv.test.ts'],
  'Review defaults': ['config/defaults.json'],
  'Tidy styles': ['src/styles/theme.css'],
  'Add rate-limit budget': ['src/api/budget.ts', 'src/api/limits.ts'],
  'Write checkout tests': ['test/checkout.test.ts'],
  'Rename columns': ['src/import/columns.ts'],
  'Handle empty cart': ['src/cart/empty.ts', 'src/cart/Cart.tsx'],
  'Cache price lookups': ['src/pricing/cache.ts'],
  'Explain export options': ['docs/export.md'],
  'Fix totals rounding': ['src/cart/totals.ts', 'test/totals.test.ts'],
  'Add retry to webhooks': ['src/webhooks/retry.ts'],
  'Polish empty states': ['src/ui/EmptyState.tsx'],
  'Split order service': ['src/orders/service.ts', 'src/orders/repository.ts', 'src/orders/index.ts']
}
/** Message bodies for some kinds of work. */
const BODIES: Record<string, string> = {
  'Fix API limits': 'Requests over the budget now wait for the next window instead of failing.',
  'Add rate-limit budget': 'Each shop gets a budget per minute.\nThe checkout reads it before calling the payment API.',
  'Handle empty cart': 'Show a friendly empty state and hide the pay button.',
  'Split order service': 'Move storage into a repository so the service can be tested without a database.'
}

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
  // Staging uses Git directly, outside `git()`, so the seeded sequence and dates stay as they were.
  let current = 'main'
  const touch = (subject: string) => {
    for (const file of FILES[subject] ?? ['notes.md']) {
      // Only its own branch changes a branch's folder, so merges never conflict.
      const folder = /^(feat|fix)\//.test(current) ? current.replace(/^(feat|fix)\//, 'src/') : `notes/${current}`
      const path = current === 'main' ? file : `${folder}/${file.split('/').pop()}`
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      appendFileSync(join(dir, path), `${subject}\n`)
      execFileSync('git', ['add', '--', path], { cwd: dir })
    }
  }
  const commit = (subject: string) => {
    touch(subject)
    const body = BODIES[subject] ? ['-m', BODIES[subject]] : []
    git(['commit', '-q', '--allow-empty', '-m', subject, ...body], pick(AUTHORS))
  }
  const checkout = (args: string[], branch: string) => {
    git(['checkout', '-q', ...args])
    current = branch
  }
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
      checkout(['main'], 'main')
      git(['merge', '-q', '--no-ff', '--no-edit', '-m', `Merge ${branch.name}`, branch.name], pick(AUTHORS))
      made++
      branch.commits = 0
      if (next() < 0.7) {
        git(['branch', '-q', '-D', branch.name])
        open.splice(open.indexOf(branch), 1)
      }
    } else {
      const branch = next() < 0.35 || !open.length ? undefined : pick(open)
      checkout([branch?.name ?? 'main'], branch?.name ?? 'main')
      commit(pick(WORK))
      made++
      if (branch) branch.commits++
    }
  }
  // Two branches still in progress at the top, like the board's worktree cards.
  for (const name of ['fix/api-rate-limits', 'feat/checkout-redesign']) {
    checkout(['-b', name, 'main'], name)
    commit(name === 'fix/api-rate-limits' ? 'Fix API limits' : 'Add checkout UI')
    commit(name === 'fix/api-rate-limits' ? 'Add rate-limit budget' : 'Update payment flow')
  }
  checkout(['main'], 'main')
  commit('Review defaults')
  return dir
}
