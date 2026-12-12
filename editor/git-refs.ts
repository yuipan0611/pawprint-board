import type { GitCommit, GitControls } from './protocol'
import type { RefKind } from './git-copy'
import { gitIcon } from './git-controls'

type RefMark = { name: string; kind: RefKind; icon: 'locate' | 'branches' | 'cloud' | 'tag' }
const order: RefKind[] = ['current', 'upstream', 'local', 'remote', 'tag']

/** Use the refs on this specific commit. A branch can point into the middle of a cat's path. */
export function commitRefs(commit: GitCommit, controls?: GitControls): RefMark[] {
  const marks: RefMark[] = []
  const isHead = commit.refs.includes('HEAD')
  for (const ref of new Set(commit.refs)) {
    const local = ref.startsWith('refs/heads/')
    const remote = ref.startsWith('refs/remotes/')
    const tag = ref.startsWith('refs/tags/')
    if (!(local || remote || tag) || (remote && ref.endsWith('/HEAD'))) continue
    const current = isHead && local && ref === controls?.head
    const kind = current ? 'current' : ref === controls?.upstream ? 'upstream' : local ? 'local' : remote ? 'remote' : 'tag'
    const icon = current ? 'locate' : local ? 'branches' : remote ? 'cloud' : 'tag'
    marks.push({ name: ref.replace(/^refs\/(heads|remotes|tags)\//, ''), kind, icon })
  }
  if (isHead && !marks.some(mark => mark.kind === 'current')) marks.push({ name: 'HEAD', kind: 'current', icon: 'locate' })
  return marks.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name))
}

export function refGroups(marks: RefMark[]): RefMark[][] {
  if (!marks.length) return []
  const groups = new Map<RefKind, RefMark[]>()
  for (const mark of marks.slice(1)) {
    const group = groups.get(mark.kind)
    if (group) group.push(mark)
    else groups.set(mark.kind, [mark])
  }
  return [[marks[0]], ...groups.values()]
}

export function refBadge(marks: RefMark[], labels: Record<RefKind, string>, named: boolean, action?: () => void) {
  const first = marks[0]
  const badge = document.createElement(action ? 'button' : 'span')
  badge.className = 'git-badge'
  badge.dataset.kind = first.kind
  const names = marks.map(mark => mark.name).join(', ')
  badge.setAttribute('aria-label', labels[first.kind] + ' · ' + names)
  if (badge instanceof HTMLButtonElement && action) {
    badge.type = 'button'
    badge.dataset.refNames = names
    badge.dataset.refLabel = labels[first.kind]
    badge.addEventListener('click', action)
  }
  badge.append(gitIcon(first.icon))
  if (named || marks.length > 1) {
    const label = document.createElement('span')
    label.textContent = named ? first.name : String(marks.length)
    badge.append(label)
  }
  return badge
}

/** One tooltip outside the scroll area so long names also fit on the first and last rows. */
export function attachRefHelp(panel: HTMLElement) {
  const tip = document.createElement('div')
  tip.className = 'git-ref-help'
  tip.id = 'git-ref-help'
  tip.setAttribute('role', 'tooltip')
  tip.hidden = true
  panel.append(tip)
  let owner: HTMLElement | undefined
  const close = () => {
    owner?.removeAttribute('aria-describedby')
    owner = undefined
    tip.hidden = true
  }
  const show = (button: HTMLElement) => {
    close()
    owner = button
    const title = document.createElement('strong')
    title.textContent = button.dataset.refLabel ?? ''
    tip.replaceChildren(title, document.createTextNode(button.dataset.refNames ?? ''))
    tip.hidden = false
    button.setAttribute('aria-describedby', tip.id)
    const row = button.getBoundingClientRect()
    const box = panel.getBoundingClientRect()
    tip.style.left = Math.max(4, Math.min(row.left - box.left, box.width - tip.offsetWidth - 4)) + 'px'
    tip.style.top = (box.bottom - row.bottom >= tip.offsetHeight ? row.bottom : row.top - tip.offsetHeight) - box.top + 'px'
  }
  const from = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLElement>('button.git-badge') : null
  for (const event of ['focusin', 'pointerover']) panel.addEventListener(event, e => {
    const button = from(e.target)
    if (button && button !== owner) show(button)
  })
  panel.addEventListener('pointerout', e => {
    if (!owner || !(e.target instanceof Node) || !(owner.contains(e.target) || tip.contains(e.target))) return
    if (e.relatedTarget instanceof Node && (owner.contains(e.relatedTarget) || tip.contains(e.relatedTarget))) return
    const focused = from(document.activeElement)
    if (focused && focused !== owner) show(focused)
    else if (!focused) close()
  })
  panel.addEventListener('focusout', () => {
    if (!owner?.matches(':hover') && !tip.matches(':hover')) close()
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && owner && panel.getClientRects().length) {
      close()
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }, true)
  panel.addEventListener('scroll', close, true)
  return close
}
