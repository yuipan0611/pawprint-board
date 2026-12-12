import { gitCopy, type Tool } from './git-copy'
import { gitIcon, gitSelect } from './git-controls'
import type { GitControls } from './protocol'

export function createGitToolbar(copy: ReturnType<typeof gitCopy>, run: (tool: Tool, scope?: string) => void) {
  const bar = document.createElement('div')
  bar.className = 'git-tools'
  const heading = document.createElement('h2')
  heading.textContent = copy.graph
  bar.append(heading)
  const picker = document.createElement('select')
  const controls = new Map<Tool, HTMLButtonElement | HTMLSelectElement>()
  const names = new Map<Tool, HTMLElement>()
  let shown: HTMLElement | undefined
  let hover: HTMLElement | undefined
  let focus: HTMLElement | undefined
  const show = (item?: HTMLElement) => {
    shown?.removeAttribute('data-tip')
    shown = item
    if (!item) return
    item.setAttribute('data-tip', '')
    const tip = item.querySelector<HTMLElement>('.git-tooltip')!
    const panel = bar.getBoundingClientRect()
    const left = item.getBoundingClientRect().left
    tip.style.left = Math.max(panel.left + 4 - left, Math.min(0, panel.right - 4 - tip.offsetWidth - left)) + 'px'
  }
  for (const key of ['branches', 'locate', 'fetch', 'pull', 'push', 'refresh'] as const) {
    const wrap = document.createElement('div')
    const [name, help] = copy.tools[key]
    const tip = document.createElement('div')
    const heading = document.createElement('strong')
    const description = document.createElement('span')
    tip.className = 'git-tooltip'
    heading.setAttribute('aria-hidden', 'true')
    heading.textContent = name
    description.id = 'git-tip-' + key
    description.setAttribute('role', 'tooltip')
    description.textContent = help
    tip.append(heading, description)
    let control: HTMLButtonElement | HTMLSelectElement
    if (key === 'branches') {
      control = picker
      picker.addEventListener('change', () => run(key, picker.value))
    } else {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'btn'
      button.append(gitIcon(key))
      button.addEventListener('click', () => run(key))
      control = button
    }
    control.dataset.gitTool = key
    control.setAttribute('aria-label', name)
    control.setAttribute('aria-describedby', description.id)
    controls.set(key, control)
    names.set(key, heading)
    wrap.append(key === 'branches' ? gitSelect(picker, 'branches') : control, tip)
    wrap.addEventListener('pointerenter', () => { hover = wrap; show(wrap) })
    wrap.addEventListener('pointerleave', () => { hover = undefined; show(focus) })
    control.addEventListener('focus', () => { focus = wrap; show(wrap) })
    control.addEventListener('blur', () => { focus = undefined; show(hover) })
    bar.append(wrap)
  }
  // Escape also dismisses pointer-only help when keyboard focus is elsewhere on the board.
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && shown && bar.getClientRects().length) {
      event.preventDefault()
      event.stopImmediatePropagation()
      show()
    }
  }, true)
  let previousOptions = ''
  function update(state: GitControls | undefined, scope: string, disabled: boolean) {
    const options = [[ 'auto', copy.auto ], ['all', copy.all], ['current', copy.current],
      ...(state?.refs ?? []).map(ref => [ref, ref.replace(/^refs\/(heads|remotes)\//, '')])]
    const signature = JSON.stringify(options)
    if (signature !== previousOptions) {
      previousOptions = signature
      picker.replaceChildren(...options.map(([value, label]) => new Option(label, value)))
    }
    picker.value = scope
    const label = copy.tools.branches[0] + ' · ' + (picker.selectedOptions[0]?.textContent || copy.auto)
    picker.setAttribute('aria-label', label)
    names.get('branches')!.textContent = label
    for (const [key, control] of controls) {
      control.disabled = disabled || (!state && key !== 'refresh')
    }
  }
  return { bar, update }
}
