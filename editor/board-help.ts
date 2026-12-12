import type { Help } from './box-copy'

// A single floating tip stays above the canvas even inside a scrollable palette.
// Each control also owns a persistent description for screen readers.
export function createBoardHelp(host: HTMLElement) {
  const tip = document.createElement('div')
  tip.className = 'board-tip'
  tip.hidden = true
  tip.setAttribute('aria-hidden', 'true')
  host.append(tip)
  let owner: HTMLElement | undefined
  function hide() { tip.hidden = true; owner = undefined }
  function leave(event: FocusEvent | PointerEvent) {
    const next = event.relatedTarget
    if (next instanceof Node && (tip.contains(next) || owner?.contains(next))) return
    if (owner?.matches(':focus, :hover') || tip.matches(':hover')) return
    hide()
  }
  tip.onpointerleave = leave
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !tip.hidden) {
      hide()
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }, true)
  function attach<T extends HTMLElement>(node: T, id: string, [name, help]: Help): T {
    node.removeAttribute('title')
    node.setAttribute('aria-label', name)
    const description = document.createElement('span')
    description.id = 'board-tip-' + id
    description.hidden = true
    description.setAttribute('role', 'tooltip')
    description.textContent = help
    node.append(description)
    node.setAttribute('aria-describedby', description.id)
    const show = () => {
      owner = node
      const heading = document.createElement('strong')
      heading.textContent = name
      tip.replaceChildren(heading, document.createTextNode(help))
      tip.hidden = false
      const rect = node.getBoundingClientRect()
      tip.style.left = Math.max(4, Math.min(rect.left, innerWidth - tip.offsetWidth - 4)) + 'px'
      tip.style.top = (rect.bottom + tip.offsetHeight <= innerHeight ? rect.bottom : rect.top - tip.offsetHeight) + 'px'
    }
    node.addEventListener('focus', show)
    node.addEventListener('pointerenter', show)
    node.addEventListener('blur', leave)
    node.addEventListener('pointerleave', leave)
    node.addEventListener('pointerdown', hide)
    return node
  }
  return { attach, hide }
}
