// The Git history panel beside the board: a project picker, the cat-paw graph and the details of
// the commit you pick (a paw picks its path's latest commit). It reads history through the worker
// and keeps no Git data in the board file. Coats and the markings' reference row stay for as long
// as the board is open.

import './protocol'
import type { GitCommit, GitCommitDetail, GitFileChange, GitProject, GitControls } from './protocol'
import { gitCopy, type Tool } from './git-copy'
import { gitSelect } from './git-controls'
import { createGitToolbar } from './git-toolbar'
import * as GG from './gitgraph'

export type GitPanel = {
  readonly element: HTMLElement
  /** Loads projects and history the first time it is shown. */
  show(): void
}

const PAGE = 50
/** From this many columns the graph drops the grain and pencil wobble and draws smaller dots. */
export const DENSE_COLUMNS = 6

const PAW_FILL = 'M-11 9C-15 5-16-6-10.5-11.5C-6-16 6-16 10.5-11.5C16-6 15 5 11 9L11 16L-11 16Z'
const PAW_LINE = 'M-11 9C-15 5-16-6-10.5-11.5C-6-16 6-16 10.5-11.5C16-6 15 5 11 9'
const PADS =
  '<ellipse cx="-8" cy="-5.5" rx="2.3" ry="2.9"/><ellipse cx="-3" cy="-9.6" rx="2.4" ry="3"/>' +
  '<ellipse cx="3" cy="-9.6" rx="2.4" ry="3"/><ellipse cx="8" cy="-5.5" rx="2.3" ry="2.9"/>' +
  '<path d="M0 -2.6C3.6 -2.6 6.4 1 6.2 3.6C6 6.4 2.6 6 0 6C-2.6 6 -6 6.4 -6.2 3.6C-6.4 1 -3.6 -2.6 0 -2.6Z"/>'

const DEFS =
  '<defs>' +
  '<filter id="pbg-pencil" x="-10%" y="-10%" width="120%" height="120%">' +
  '<feTurbulence type="fractalNoise" baseFrequency="0.07" numOctaves="2" seed="4" result="n"/>' +
  '<feDisplacementMap in="SourceGraphic" in2="n" scale="1.8" xChannelSelector="R" yChannelSelector="G"/></filter>' +
  '<filter id="pbg-grain" x="0" y="0" width="100%" height="100%">' +
  '<feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="9" result="n"/>' +
  '<feColorMatrix in="n" type="matrix" values="0 0 0 0 0.2  0 0 0 0 0.16  0 0 0 0 0.12  0.9 0 0 0 -0.42" result="specks"/>' +
  '<feComposite in="specks" in2="SourceGraphic" operator="in" result="grain"/>' +
  '<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="grain"/></feMerge></filter>' +
  '</defs>'

/**
 * The graph's SVG content: links, arms with their coats and markings, commit dots and paws.
 * `path` highlights one path and dims the rest; `row` marks one commit. A dense graph is drawn
 * flat: no grain, no pencil wobble, smaller dots. Coats and markings stay the same.
 */
export function graphMarkup(graph: GG.GitLayout, options: { path?: number; row?: number; dense?: boolean } = {}): string {
  const { path: selectedPath, row: selectedRow, dense = false } = options
  const dim = (pathIndex: number) => (selectedPath !== undefined && selectedPath !== pathIndex ? ' dim' : '')
  const grain = dense ? '' : ' filter="url(#pbg-grain)"'
  const pencil = dense ? '' : ' filter="url(#pbg-pencil)"'

  const parts: string[] = [DEFS, '<g class="links">']
  for (const link of graph.links) {
    const lit = selectedPath === undefined || link.paths.includes(selectedPath)
    parts.push(`<path class="link${lit ? '' : ' dim'}" d="${GG.linkPath(link, graph)}"/>`)
  }
  parts.push('</g><g class="arms">')
  for (const path of graph.paths) {
    const coat = GG.COATS[path.coat]
    const { top, bottom } = GG.armSpan(path, graph)
    const x = GG.colX(path.col) - GG.ARM_W / 2
    const rect = `x="${x}" y="${top}" width="${GG.ARM_W}" height="${bottom - top}" rx="${GG.ARM_W / 2}"`
    parts.push(`<g class="arm${dim(path.index)}" data-path="${path.index}" data-coat="${coat.id}" data-key="${escapeAttr(path.key)}">`)
    parts.push(`<clipPath id="pbg-clip-${path.index}"><rect ${rect}/></clipPath>`)
    parts.push(`<g clip-path="url(#pbg-clip-${path.index})"${grain}><rect ${rect} fill="${coat.base}"/>`)
    if (coat.id === 'tuxedo') {
      parts.push(`<ellipse cx="${GG.colX(path.col)}" cy="${top + 14}" rx="${GG.ARM_W * 0.8}" ry="20" fill="${coat.marks[0]}"/>`)
    }
    for (const { segment, top: segmentTop } of GG.armSegments(path, graph)) {
      for (const mark of GG.segmentMarks(path.coat, path.key, segment)) {
        const cx = round(GG.colX(path.col) + mark.x)
        const cy = round(segmentTop + mark.y)
        const turn = mark.angle ? ` transform="rotate(${mark.angle} ${cx} ${cy})"` : ''
        parts.push(
          mark.kind === 'stripe'
            ? `<rect data-seg="${segment}" x="${round(cx - mark.w / 2)}" y="${round(cy - mark.h / 2)}" width="${round(mark.w)}" height="${round(mark.h)}" rx="${round(mark.h / 2)}" fill="${mark.color}"${turn}/>`
            : `<ellipse data-seg="${segment}" cx="${cx}" cy="${cy}" rx="${round(mark.w / 2)}" ry="${round(mark.h / 2)}" fill="${mark.color}"${turn}/>`
        )
      }
    }
    parts.push(`</g><rect class="line"${pencil} ${rect}/></g>`)
  }
  parts.push('</g><g class="dots">')
  graph.cells.forEach((cell, row) => {
    const on = row === selectedRow ? ' on' : ''
    parts.push(`<circle class="dot${dim(cell.path)}${on}" data-row="${row}" cx="${GG.colX(cell.col)}" cy="${GG.rowY(row)}" r="${on ? 6 : dense ? 3.6 : 4.6}"/>`)
  })
  parts.push('</g><g class="paws">')
  for (const path of graph.paths) {
    const coat = GG.COATS[path.coat]
    const on = selectedPath === path.index
    parts.push(
      `<g class="paw${dim(path.index)}${on ? ' on' : ''}" data-path="${path.index}" transform="translate(${GG.colX(path.col)} ${GG.pawY(path.rows[0])})">` +
        `<path d="${PAW_FILL}" fill="${coat.paw}"${grain}/>` +
        `<path class="line" d="${PAW_LINE}"${pencil}/>` +
        `<g fill="${coat.pads}">${PADS}</g>` +
        (on ? '<circle class="ring" r="18.5"/>' : '') +
        `<title>${escapeText(path.name ?? 'Merged branch')} · ${coat.name}</title></g>`
    )
  }
  parts.push('</g>')
  return parts.join('')
}

export function createGitPanel(options: { preferredProject: () => string | undefined; onClose: () => void }): GitPanel {
  let started = false
  let projects: GitProject[] | undefined
  let projectId: string | undefined
  let commits: GitCommit[] = []
  let hasMore = false
  let version: string | undefined
  let needsReload = false
  let loading: 'projects' | 'history' | 'more' | null = null
  let problem: string | undefined
  /** The highlighted path's key. */
  let selected: string | undefined
  /** The picked commit's hash; without one the card shows the highlighted path's latest commit. */
  let picked: string | undefined
  let layout: GG.GitLayout | undefined
  /** Scroll the shown commit into view on the next render: set when the user picks something. */
  let reveal = false
  let request = 0
  const anchors = new Map<string, string>()
  const coats = new Map<string, number>()
  /** Commit details by project and hash, read once each. */
  const details = new Map<string, GitCommitDetail | 'loading' | 'failed'>()

  const element = el('section', 'gitpanel')
  element.setAttribute('aria-label', 'Git history')

  const bridge = () => (globalThis as { orca?: typeof orca }).orca?.plugin

  const copy = gitCopy((globalThis as { orca?: typeof orca }).orca?.locale)
  let scope = 'auto'
  let controls: GitControls | undefined
  let working = false
  let feedback = ''
  const toolbar = createGitToolbar(copy, perform)
  const targetLine = el('div', 'git-target')
  const resultLine = el('div', 'git-result')
  resultLine.setAttribute('role', 'status')
  element.append(renderHeader(), toolbar.bar, targetLine, resultLine)

  async function perform(tool: Tool, value?: string) {
    if (working || loading) return
    if (tool === 'refresh') {
      feedback = ''
      return projectId ? loadHistory('refresh') : loadProjects()
    }
    if (tool === 'branches') {
      scope = value ?? 'auto'
      feedback = ''
      return loadHistory('reset')
    }
    if (tool === 'locate') {
      if (!controls?.headHash) return
      const id = projectId
      if (!commits.some(commit => commit.hash === controls?.headHash)) {
        scope = 'current'
        await loadHistory('reset')
      }
      if (id !== projectId) return
      const row = commits.findIndex(commit => commit.hash === controls?.headHash)
      if (layout && row >= 0) {
        picked = commits[row].hash
        selected = layout.paths[layout.cells[row].path]?.key
        reveal = true
        render()
      }
      return
    }
    const plugin = bridge()
    if (!plugin || !projectId || !controls) return
    working = true
    feedback = copy.tools[tool][0] + ' · ' + copy.working
    render()
    try {
      const result = await plugin.request('git.action', { projectId, action: tool, target: controls.target }, { timeoutMs: 75000 })
      feedback = result.status === 'done' ? copy.done[tool] : copy.status[result.status]
    } catch {
      feedback = copy.status.failed
    }
    try { await loadHistory('refresh') }
    finally { working = false; render() }
  }

  function explain(error: unknown): string {
    const code = (error as { code?: string }).code
    if (code === 'unavailable') return 'Git history is not available here. Check that Git is installed and Pawprint Board is enabled.'
    if (code === 'capability_denied' || code === 'consent_required') return 'Pawprint Board needs permission to read your workspaces.'
    if (code === 'conflict') return 'Git history changed. Reload history to continue.'
    return 'Could not read the Git history.'
  }

  async function loadProjects() {
    const plugin = bridge()
    if (!plugin) {
      problem = 'Git history appears when this board is open in Orca.'
      render()
      return
    }
    loading = 'projects'
    render()
    try {
      const result = await plugin.request('git.projects', undefined, { timeoutMs: 8000 })
      const list = result.projects
      projects = list
      problem = undefined
      const preferred = options.preferredProject()
      projectId = (list.find((project) => project.name === preferred) ?? list[0])?.id
    } catch (error) {
      problem = explain(error)
    } finally {
      loading = null
    }
    if (projectId) await loadHistory('reset')
    else render()
  }

  async function loadHistory(mode: 'reset' | 'more' | 'refresh') {
    const plugin = bridge()
    const id = projectId
    if (!plugin || !id) return
    const token = ++request
    loading = mode === 'more' ? 'more' : 'history'
    if (mode === 'reset') {
      commits = []
      hasMore = false
      version = undefined
      needsReload = false
      problem = undefined
      layout = undefined
      selected = undefined
      picked = undefined
    }
    render()
    const target = mode === 'refresh' ? Math.max(PAGE, commits.length) : PAGE
    const offset = mode === 'more' ? commits.length : 0
    const loaded: GitCommit[] = []
    let nextVersion = mode === 'more' ? version : undefined
    let more = false
    try {
      if (mode !== 'more') {
        const fresh = await plugin.request('git.controls', { projectId: id }, { timeoutMs: 15000 })
        if (token !== request) return
        controls = fresh
        if (!['auto', 'all', 'current'].includes(scope) && !controls.refs.includes(scope)) scope = 'auto'
      }
      do {
        const result = await plugin.request(
          'git.history',
          {
            projectId: id, scope,
            skip: offset + loaded.length,
            limit: Math.min(500, target - loaded.length),
            ...(nextVersion === undefined ? {} : { version: nextVersion })
          },
          { timeoutMs: 15000 }
        )
        if (token !== request) return
        loaded.push(...result.commits)
        nextVersion = result.version
        more = result.hasMore
      } while (mode === 'refresh' && more && loaded.length < target)

      commits = mode === 'more' ? [...commits, ...loaded] : loaded
      hasMore = more
      version = nextVersion
      needsReload = false
      problem = undefined
      if (!anchors.has(id) && commits.length) anchors.set(id, commits[0].hash)
      layout = GG.layoutGraph(commits, { repo: id, coats, anchor: anchors.get(id) })
      if (selected && !layout.paths.some((path) => path.key === selected)) selected = undefined
      if (picked && !commits.some((commit) => commit.hash === picked)) picked = undefined
    } catch (error) {
      if (token !== request) return
      if ((error as { code?: string }).code === 'conflict') needsReload = true
      problem = explain(error)
    } finally {
      if (token === request) loading = null
    }
    render()
  }

  // ---- rendering ------------------------------------------------------------------------------
  function render() {
    const scroll = element.querySelector('.git-scroll')
    const scrollTop = scroll?.scrollTop ?? 0
    const scrollLeft = scroll?.scrollLeft ?? 0
    element.firstElementChild?.replaceWith(renderHeader())
    element.querySelector('.git-scroll')?.remove()
    element.querySelector('.git-card')?.remove()
    toolbar.update(controls, scope, loading !== null || working)
    const target = controls?.target
    const local = target?.branch.replace(/^refs\/heads\//, '') || controls?.headHash.slice(0, 8) || ''
    const tracking = target?.remote && target?.mergeRef ? ' → ' + target.remote + '/' + target.mergeRef.replace(/^refs\/heads\//, '') : ''
    targetLine.textContent = local ? copy.ready + ' · ' + local + tracking : ''
    resultLine.textContent = feedback
    const body = el('div', 'git-scroll')
    element.append(body)
    if (layout && commits.length) {
      body.append(renderGraph(layout))
      if (hasMore) {
        const more = el('button', 'btn git-more')
        more.type = 'button'
        more.textContent = loading === 'more' ? 'Loading…' : 'Load earlier commits'
        more.disabled = loading !== null || needsReload
        more.addEventListener('click', () => void loadHistory('more'))
        body.append(more)
      }
    } else {
      const status = el('div', 'git-status')
      status.textContent =
        problem ??
        (loading
          ? 'Reading Git history…'
          : projects && !projects.length
            ? 'No Git projects on this computer yet. Add a repository in Orca and it shows up here.'
            : layout
              ? 'This project has no commits yet.'
              : '')
      body.append(status)
    }
    if (problem && layout) {
      const status = el('div', 'git-status git-problem')
      status.textContent = problem
      body.prepend(status)
    }
    const card = renderCard()
    if (card) element.append(card)
    body.scrollTop = scrollTop
    body.scrollLeft = scrollLeft
    if (reveal) {
      reveal = false
      revealShown(body)
    }
    if (card) loadDetail()
  }

  function renderHeader(): HTMLElement {
    const header = el('header')
    const title = el('h2')
    title.textContent = 'Git history'
    header.append(title)
    if (projects && projects.length) {
      const picker = el('select', 'git-project')
      picker.disabled = working
      picker.title = 'Project'
      picker.setAttribute('aria-label', 'Project')
      for (const project of projects) {
        const option = el('option')
        option.value = project.id
        option.textContent = project.name
        option.selected = project.id === projectId
        picker.append(option)
      }
      picker.addEventListener('change', () => {
        projectId = picker.value
        scope = 'auto'
        controls = undefined
        feedback = ''
        void loadHistory('reset')
      })
      header.append(gitSelect(picker, 'project'))
    }
    header.append(iconButton('×', 'Hide Git history', options.onClose))
    return header
  }

  function renderGraph(graph: GG.GitLayout): HTMLElement {
    const rows = graph.commits.length
    const graphWidth = GG.LEFT + graph.columns * GG.COL_W + 4
    const labelsRight = Math.max(...graph.commits.map((_, row) => GG.labelX(graph, row)))
    const height = GG.rowY(rows - 1) + GG.ROW_H
    const selectedPath = graph.paths.find((path) => path.key === selected)
    const shown = shownCommit()
    const pickedRow = picked && shown ? shown.row : undefined
    const dim = (pathIndex: number) => (selectedPath && selectedPath.index !== pathIndex ? ' dim' : '')
    const dense = graph.columns >= DENSE_COLUMNS

    const canvas = el('div', 'git-canvas')
    // Wide enough for the arms and a short label; labels use whatever width the panel has.
    canvas.style.width = `max(${labelsRight + 140}px, 100%)`
    canvas.style.height = `${height}px`
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.classList.add('git-graph')
    svg.setAttribute('width', String(graphWidth))
    svg.setAttribute('height', String(height))
    svg.setAttribute('viewBox', `0 0 ${graphWidth} ${height}`)
    svg.classList.toggle('dense', dense)
    svg.innerHTML = graphMarkup(graph, { path: selectedPath?.index, row: pickedRow, dense })
    svg.addEventListener('click', (event) => {
      const dot = (event.target as Element).closest('[data-row]')
      if (dot) {
        pick(Number(dot.getAttribute('data-row')))
        return
      }
      const hit = (event.target as Element).closest('[data-path]')
      if (!hit) return
      const path = graph.paths.find((candidate) => candidate.index === Number(hit.getAttribute('data-path')))
      if (path) select(path.key)
    })
    canvas.append(svg)

    const tips = new Map(graph.paths.map((path) => [path.rows[0], path]))
    graph.commits.forEach((commit, row) => {
      const line = el('div', `git-row${dim(graph.cells[row].path)}${row === pickedRow ? ' on' : ''}`)
      line.dataset.row = String(row)
      line.style.left = `${GG.labelX(graph, row)}px`
      line.style.top = `${GG.rowY(row) - 11}px`
      const tip = tips.get(row)
      if (tip?.name) {
        // The branch name sits beside its paw's row; it selects the path like the paw does.
        const chip = el('button', `git-branch${selectedPath?.index === tip.index ? ' on' : ''}`)
        chip.type = 'button'
        const coat = el('span', 'git-coat')
        coat.style.background = GG.COATS[tip.coat].paw
        const label = el('span')
        label.textContent = tip.refs.length > 1 ? `${tip.name} +${tip.refs.length - 1}` : tip.name
        chip.title = tip.refs.map((ref) => ref.replace(/^refs\/heads\//, '')).join(', ')
        chip.append(coat, label)
        chip.addEventListener('click', () => select(tip.key))
        line.append(chip)
      } else {
        // A branch pointing into the middle of a path has no paw; name it on its commit.
        for (const ref of commit.refs) {
          if (!ref.startsWith('refs/heads/')) continue
          const chip = el('span', 'git-ref')
          chip.textContent = ref.slice(11)
          line.append(chip)
        }
      }
      const text = el('button', 't')
      text.type = 'button'
      text.textContent = commit.subject || '(no message)'
      text.title = `${commit.subject}\n${commit.hash.slice(0, 7)} · ${commit.author}`
      text.addEventListener('click', () => pick(row))
      line.append(text)
      canvas.append(line)
    })
    return canvas
  }

  /** The commit the card shows: the picked one, or the highlighted path's latest. */
  function shownCommit(): { commit: GitCommit; row: number; path: GG.GitPath } | undefined {
    const path = layout?.paths.find((candidate) => candidate.key === selected)
    if (!layout || !path) return undefined
    const pickedRow = picked ? layout.commits.findIndex((commit) => commit.hash === picked) : -1
    const row = pickedRow >= 0 && layout.cells[pickedRow].path === path.index ? pickedRow : path.rows[0]
    return { commit: layout.commits[row], row, path }
  }

  function renderCard(): HTMLElement | undefined {
    const shown = shownCommit()
    if (!shown || !projectId) return undefined
    const { commit, row, path } = shown
    const coat = GG.COATS[path.coat]
    const card = el('div', 'git-card')
    card.setAttribute('aria-label', 'Commit details')
    const head = el('div', 'git-card-head')
    const swatch = el('span', 'git-coat')
    swatch.style.background = coat.base
    swatch.title = coat.name
    const name = el('strong')
    name.textContent = path.name ?? 'Merged branch'
    head.append(swatch, name, iconButton('×', 'Clear the highlight', () => select(undefined)))
    const label = el('div', 'git-card-label')
    label.textContent = row === path.rows[0] ? 'Latest commit' : 'Commit'
    if (commit.parents.length > 1) label.textContent += ' · merge'
    const subject = el('div', 'git-card-subject')
    subject.textContent = commit.subject || '(no message)'
    const meta = el('div', 'git-card-meta')
    const date = new Date(commit.time * 1000)
    meta.textContent = `${commit.hash.slice(0, 7)} · ${commit.author} · ${ago(commit.time)}`
    meta.title = `${commit.hash}\n${date.toLocaleString()}`
    card.append(head, label, subject, meta)

    const names = commit.refs.filter(ref => ref.startsWith('refs/heads/') || ref.startsWith('refs/remotes/') || ref.startsWith('refs/tags/'))
    if (names.length) {
      const refs = el('div', 'git-card-refs')
      for (const ref of names) {
        const chip = el('span', 'git-ref')
        chip.textContent = ref.startsWith('refs/tags/') ? `tag ${ref.slice(10)}` : ref.replace(/^refs\/(heads|remotes)\//, '')
        refs.append(chip)
      }
      card.append(refs)
    }

    const detail = details.get(`${projectId}\u0000${commit.hash}`)
    if (detail === undefined || detail === 'loading') {
      card.append(note('Reading the commit…'))
    } else if (detail === 'failed') {
      card.append(note('Could not read this commit.'))
    } else {
      if (detail.body) {
        const body = el('div', 'git-card-body')
        body.textContent = detail.body
        card.append(body)
      }
      const files = el('div', 'git-card-label')
      files.textContent = detail.filesTotal === 1 ? '1 changed file' : `${detail.filesTotal} changed files`
      if (commit.parents.length > 1) files.title = 'Compared with the line it was merged into'
      card.append(files)
      if (detail.files.length) {
        const list = el('ul', 'git-files')
        for (const file of detail.files) list.append(fileRow(file))
        card.append(list)
      }
      if (detail.filesTotal > detail.files.length) card.append(note(`and ${detail.filesTotal - detail.files.length} more`))
    }
    return card
  }

  /** Keeps the picked commit (and the paw above a path's latest commit) visible above the card. */
  function revealShown(body: HTMLElement) {
    const shown = shownCommit()
    if (!shown) return
    const top = (shown.row === shown.path.rows[0] ? GG.pawY(shown.row) - 20 : GG.rowY(shown.row) - GG.ROW_H / 2) - 8
    const bottom = GG.rowY(shown.row) + GG.ROW_H / 2 + 8
    if (top < body.scrollTop) body.scrollTop = Math.max(0, top)
    else if (bottom > body.scrollTop + body.clientHeight) body.scrollTop = bottom - body.clientHeight
  }

  /** Reads the shown commit's details once, then draws them if it is still shown. */
  function loadDetail() {
    const plugin = bridge()
    const shown = shownCommit()
    const id = projectId
    if (!plugin || !shown || !id) return
    const key = `${id}\u0000${shown.commit.hash}`
    if (details.has(key)) return
    details.set(key, 'loading')
    plugin
      .request('git.commit', { projectId: id, hash: shown.commit.hash }, { timeoutMs: 15000 })
      .then(
        (result) => details.set(key, result),
        () => details.set(key, 'failed')
      )
      .then(() => {
        if (projectId !== id || shownCommit()?.commit.hash !== shown.commit.hash) return
        // The card grows with the details, so keep the commit in view again.
        reveal = true
        render()
      })
  }

  function select(key: string | undefined) {
    selected = key === selected && !picked ? undefined : key
    picked = undefined
    reveal = true
    render()
  }

  /** Picks the commit on a row; picking it again clears the highlight. */
  function pick(row: number) {
    const commit = layout?.commits[row]
    if (!layout || !commit) return
    const pathIndex = layout.cells[row].path
    const path = layout.paths.find((candidate) => candidate.index === pathIndex)
    if (!path) return
    if (picked === commit.hash || (!picked && shownCommit()?.row === row)) {
      selected = undefined
      picked = undefined
    } else {
      selected = path.key
      picked = commit.hash
    }
    reveal = true
    render()
  }

  render()
  return {
    element,
    show() {
      if (started) return
      started = true
      void loadProjects()
    }
  }
}

function ago(seconds: number): string {
  const diff = Math.max(0, Date.now() / 1000 - seconds)
  const steps: [number, string][] = [[60, 'second'], [60, 'minute'], [24, 'hour'], [30, 'day'], [12, 'month']]
  let value = diff
  for (const [size, unit] of steps) {
    if (value < size) return unit === 'second' ? 'just now' : `${Math.floor(value)} ${unit}${Math.floor(value) === 1 ? '' : 's'} ago`
    value /= size
  }
  return `${Math.floor(value)} year${Math.floor(value) === 1 ? '' : 's'} ago`
}

const STATUS: Record<GitFileChange['status'], string> = {
  A: 'Added', C: 'Copied', D: 'Deleted', M: 'Modified', R: 'Renamed', T: 'Type changed', U: 'Unmerged', X: 'Changed'
}

/** A changed file: status letter, file name, then its folder in a quieter colour. */
function fileRow(file: GitFileChange): HTMLLIElement {
  const item = el('li')
  item.dataset.status = file.status
  const status = el('span', 'git-file-status')
  status.textContent = file.status
  status.title = STATUS[file.status]
  const cut = file.path.lastIndexOf('/')
  const nameText = el('span', 'git-file-name')
  nameText.textContent = file.path.slice(cut + 1)
  item.append(status, nameText)
  if (cut > 0) {
    const folder = el('span', 'git-file-dir')
    folder.textContent = file.path.slice(0, cut)
    item.append(folder)
  }
  item.title = file.from ? `${STATUS[file.status]}: ${file.from} → ${file.path}` : `${STATUS[file.status]}: ${file.path}`
  return item
}

function note(text: string): HTMLElement {
  const node = el('div', 'git-card-note')
  node.textContent = text
  return node
}

function iconButton(label: string, title: string, onClick: () => void): HTMLButtonElement {
  const node = el('button', 'btn icon')
  node.type = 'button'
  node.textContent = label
  node.title = title
  node.setAttribute('aria-label', title)
  node.addEventListener('click', onClick)
  return node
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  return node
}

function escapeAttr(value: string): string {
  return value.replace(/[&"<>\u0000]/g, (char) => `&#${char.charCodeAt(0) || 65533};`)
}

function escapeText(value: string): string {
  return value.replace(/[&<>]/g, (char) => `&#${char.charCodeAt(0)};`)
}
