// A review sheet for the cat-paw coats, per the palette doc's "看的時候怎麼比": six parallel paths
// on white, warm paper and dark backgrounds, at full and half size, drawn in detail and dense. The
// order puts every look-alike pair side by side: calico/white, white/tuxedo, tuxedo/black,
// black/gray. Coats are fixed through the remembered-coat map, the way a path keeps its coat
// after a reload, so the pairs sit together even though new paths would avoid it.
// build.mjs compiles this to coat-review.js next to coat-review.html.
import { STYLES } from '../../editor/styles'
import * as GG from '../../editor/gitgraph'
import { graphMarkup } from '../../editor/gitpanel'
import type { GitCommit } from '../../editor/protocol'

const ORDER = ['calico', 'white', 'tuxedo', 'black', 'gray', 'ginger']
const ROWS = 3
const REPO = 'coat-review'

function reviewLayout(): GG.GitLayout {
  const hash = (n: number) => n.toString(16).padStart(40, '0')
  const base = hash(1)
  const commits: GitCommit[] = []
  // Newest first, one commit of every branch per row, so the arms run side by side.
  for (let depth = 0; depth < ROWS; depth++) {
    ORDER.forEach((coat, branch) => {
      const n = 100 + branch * 10 + (ROWS - depth)
      commits.push({
        hash: hash(n),
        parents: [depth === ROWS - 1 ? base : hash(n - 1)],
        refs: depth === 0 ? [`refs/heads/${coat}`] : [],
        subject: coat,
        author: 'Mia',
        time: 0
      })
    })
  }
  commits.push({ hash: base, parents: [], refs: [], subject: 'base', author: 'Mia', time: 0 })
  const coats = new Map(ORDER.map((coat) => [`${REPO}\u0000refs/heads/${coat}`, GG.COATS.findIndex((c) => c.id === coat)]))
  return GG.layoutGraph(commits, { repo: REPO, coats })
}

const style = document.createElement('style')
style.textContent = `${STYLES}
html, body { overflow: auto; height: auto; }
body { padding: 16px; background: #e9e6df; font: 12px system-ui, sans-serif; color: #2b2722; }
.sheet { display: grid; grid-template-columns: repeat(3, max-content); gap: 14px; }
.pb.cell { display: block; height: auto; padding: 10px 12px 12px; border-radius: 10px; }
.cell h3 { margin: 0 0 6px; font-size: 11.5px; font-weight: 600; color: var(--muted); }
.cell .gitpanel { display: block; border: 0; background: transparent; overflow: visible; }
.cell .git-graph { position: static; display: block; }
.cell .names { display: flex; margin: 0 0 4px; color: var(--text); font-size: 10.5px; }
.cell .names span { width: ${GG.COL_W}px; text-align: center; }
.cell.half .zoom { zoom: 0.5; }
`
document.head.append(style)

const layout = reviewLayout()
const width = GG.LEFT + layout.columns * GG.COL_W + 4
const height = GG.rowY(layout.commits.length - 1) + GG.ROW_H
const sheet = document.createElement('div')
sheet.className = 'sheet'
for (const dense of [false, true]) {
  for (const half of [false, true]) {
    for (const bg of ['white', 'paper', 'dark']) {
      const cell = document.createElement('div')
      cell.className = `pb cell${half ? ' half' : ''}`
      cell.dataset.bg = bg
      cell.dataset.dense = String(dense)
      const title = document.createElement('h3')
      title.textContent = `${bg} · ${half ? '50%' : '100%'} · ${dense ? 'dense' : 'detailed'}`
      const panel = document.createElement('section')
      panel.className = 'gitpanel'
      const zoom = document.createElement('div')
      zoom.className = 'zoom'
      const names = document.createElement('div')
      names.className = 'names'
      names.style.paddingLeft = `${GG.colX(0) - GG.COL_W / 2}px`
      for (const path of [...layout.paths].sort((a, b) => a.col - b.col)) {
        const label = document.createElement('span')
        label.textContent = GG.COATS[path.coat].id
        names.append(label)
      }
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.classList.add('git-graph')
      svg.setAttribute('width', String(width))
      svg.setAttribute('height', String(height))
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
      svg.innerHTML = graphMarkup(layout, { dense })
      zoom.append(names, svg)
      panel.append(zoom)
      cell.append(title, panel)
      sheet.append(cell)
    }
  }
}
document.body.append(sheet)
document.body.dataset.ready = 'true'
