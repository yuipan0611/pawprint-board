// Drives the transpiled editor in headless Chromium against a stand-in Orca host.
// Usage: node drive.mjs <out from build.mjs> <repo> <path to an existing playwright-core> <shots dir>
// Exits 1 if any check fails.
import http from 'node:http'
import { readFileSync, mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
const [site, repo, pwPath, shots] = process.argv.slice(2)
const { chromium } = createRequire(import.meta.url)(pwPath)
mkdirSync(shots, { recursive: true })
const boards = {
  example: readFileSync(`${repo}/fixtures/example.worktree-board.json`, 'utf8'),
  empty: readFileSync(`${repo}/fixtures/empty.worktree-board.json`, 'utf8')
}
let custom = ''
// The Git panel reads a real repository's history, built here and read with the worker's own code.
const { makeDemoRepo } = await import(join(repo, 'tools/preview/demo-repo.ts'))
const { readCommit, readHistory } = await import(join(repo, 'worker/git.ts'))
const demoRepo = makeDemoRepo()
const gitHistory = (await readHistory(demoRepo, { skip: 0, limit: 500 })).commits
const gitDetails = {}
for (const commit of gitHistory) gitDetails[commit.hash] = await readCommit(demoRepo, commit.hash)
rmSync(demoRepo, { recursive: true, force: true })
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/') {
    const text = url.searchParams.get('board') === 'custom' ? custom : boards[url.searchParams.get('board') ?? 'example']
    const html = readFileSync(join(site, 'index.html'), 'utf8').replace('<script>', `<script>window.__BOARD_TEXT__=${JSON.stringify(text)};window.__GIT_HISTORY__=${JSON.stringify(gitHistory)};window.__GIT_DETAILS__=${JSON.stringify(gitDetails)};`)
    res.writeHead(200, { 'content-type': 'text/html' }).end(html)
    return
  }
  try {
    const body = readFileSync(join(site, url.pathname))
    const type = { '.js': 'text/javascript', '.html': 'text/html' }[extname(url.pathname)] ?? 'text/plain'
    res.writeHead(200, { 'content-type': type }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch({ headless: true })
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`) }
const errors = []
async function open(query = 'board=example') {
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 2 })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(base + '?' + query)
  await page.waitForSelector('[data-item], .empty')
  await page.waitForTimeout(150)
  return page
}
const center = async (page, sel) => { const b = await page.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b } }
const blank = (page, avoid = []) => page.evaluate((avoid) => {
  for (let y = 520; y > 120; y -= 40) for (let x = 120; x < 1000; x += 40) {
    const hit = document.elementFromPoint(x, y)
    if (hit?.classList.contains('canvas') && !avoid.some(([ax, ay]) => Math.hypot(ax - x, ay - y) < 260)) return { x, y }
  }
}, avoid)
const count = (page, sel) => page.locator(sel).count()
const lastBoard = async (page) => JSON.parse(await page.evaluate(() => window.__changes.at(-1) ?? 'null'))

// 1. example board renders
let page = await open()
check('example board shows 2 worktree cards, 1 note, 2 lines, 1 pinned row',
  (await count(page, '.card')) === 2 && (await count(page, '.note')) === 1 && (await count(page, 'path.hit')) === 2 && (await count(page, '.pins li')) === 1)
check('example cards are labelled as example data', (await count(page, '.badge.example')) === 2)
await page.screenshot({ path: `${shots}/01-example-paper.png` })

// 2. selection shows four arrows
let n = await center(page, '[data-item="note-1"]')
await page.mouse.click(n.x, n.y)
check('selecting a note shows four directional arrows', (await count(page, '.handle')) === 4)
await page.screenshot({ path: `${shots}/02-selected-note.png` })

// 3. drop on blank cancels
let h = await center(page, '.handle[data-handle="right"]')
await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x + 120, h.y + 40, { steps: 6 }); await page.mouse.up()
check('dropping a link on blank canvas creates nothing', (await count(page, 'path.hit')) === 2)

// 4. drag to target: preview, highlight, snap, create
await page.mouse.click(n.x, n.y)
h = await center(page, '.handle[data-handle="bottom"]')
let target = await center(page, '[data-item="wt-2"]')
await page.mouse.move(h.x, h.y); await page.mouse.down()
await page.mouse.move(target.x, target.b.y + 6, { steps: 10 })
const highlighted = await page.locator('[data-item="wt-2"].drop-target').count()
const snapped = await page.locator('path.preview.snapped').count()
await page.screenshot({ path: `${shots}/03-connect-preview.png` })
await page.mouse.up()
check('drag preview snaps to and highlights the target', highlighted === 1 && snapped === 1)
let saved = await lastBoard(page)
const newEdge = saved?.edges.find((e) => e.from === 'note-1' && e.to === 'wt-2')
check('dropping on a card creates a blocks line and saves it', (await count(page, 'path.hit')) === 3 && newEdge?.kind === 'blocks', JSON.stringify(newEdge))

// 5. Esc cancels mid-drag
await page.mouse.click(n.x, n.y)
h = await center(page, '.handle[data-handle="left"]')
target = await center(page, '[data-item="wt-1"]')
await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(target.x, target.y, { steps: 8 })
await page.keyboard.press('Escape'); await page.mouse.up()
check('Esc cancels a link in progress', (await count(page, 'path.hit')) === 3 && (await count(page, 'path.preview')) === 0)

// 6. reference toggle on selected edge
await page.locator('.edge-label').nth(2).click()
await page.locator('.selbar button', { hasText: 'Reference' }).click()
saved = await lastBoard(page)
check('a selected line can switch to reference', saved.edges.find((e) => e.id === newEdge.id)?.kind === 'refs')

// 7. moving a card moves its lines
const before = await page.locator('path.hit[data-edge="edge-1"]').getAttribute('d')
const card = await center(page, '[data-item="wt-1"] .name')
await page.mouse.move(card.x, card.y); await page.mouse.down(); await page.mouse.move(card.x + 80, card.y + 60, { steps: 8 }); await page.mouse.up()
const after = await page.locator('path.hit[data-edge="edge-1"]').getAttribute('d')
saved = await lastBoard(page)
const moved = saved.items.find((i) => i.id === 'wt-1')
check('dragging a card moves it and its connected line follows', before !== after && moved.x !== -380, `wt-1 at ${moved.x},${moved.y}`)

// 8. new note: double-click, type, Esc saves; blank note discarded
let spot = await blank(page)
await page.mouse.dblclick(spot.x, spot.y)
await page.waitForTimeout(50)
await page.keyboard.type('Ship after the rate-limit fix')
await page.keyboard.press('Escape')
saved = await lastBoard(page)
const created = saved.items.find((i) => i.text === 'Ship after the rate-limit fix')
check('double-click adds a note; typed text is saved without Git or network', !!created)
const notesBefore = await count(page, '.note')
spot = await blank(page, [[spot.x, spot.y]])
await page.mouse.dblclick(spot.x, spot.y); await page.keyboard.press('Escape')
check('a note left blank is discarded', (await count(page, '.note')) === notesBefore)

// 9. pin, create-and-pin, focus from sidebar
await page.locator(`[data-item="${created.id}"]`).hover()
await page.locator(`[data-item="${created.id}"] .pin`).click()
check('pin adds the note to the sidebar', (await count(page, '.pins li')) === 2)
await page.locator('.toolbar button', { hasText: 'Note + pin' }).click()
await page.keyboard.type('Pinned straight away'); await page.keyboard.press('Escape')
saved = await lastBoard(page)
const pinnedNew = saved.items.find((i) => i.text === 'Pinned straight away')
check('"Note + pin" creates a note pinned at the top', saved.pins[0] === pinnedNew?.id && (await count(page, '.pins li')) === 3)
await page.mouse.wheel(900, 700) // pan far away
const noteBefore = saved.items.find((i) => i.id === 'note-1')
const pinsToggle = page.locator('.panel-control.right button')
check('the canvas opens with pins collapsed', await pinsToggle.getAttribute('aria-expanded') === 'false')
await pinsToggle.press('Enter')
const pinsGrip = page.getByRole('separator', { name: 'Resize pins' })
const initialPinsWidth = Number(await pinsGrip.getAttribute('aria-valuenow'))
await pinsGrip.press('ArrowRight')
await pinsToggle.press('Space')
await pinsToggle.press('Enter')
check('resizing and reopening pins restores its width', Number(await pinsGrip.getAttribute('aria-valuenow')) === initialPinsWidth - 16)
await page.locator('.pins li .go', { hasText: 'Example data' }).click()
await page.waitForTimeout(50)
const focused = await center(page, '[data-item="note-1"]')
const canvasBox = (await page.locator('.canvas').boundingBox())
const dx = Math.abs(focused.x - (canvasBox.x + canvasBox.width / 2)), dy = Math.abs(focused.y - (canvasBox.y + canvasBox.height / 2))
const noteAfter = (await lastBoard(page)).items.find((i) => i.id === 'note-1')
check('clicking a pinned row centres the original note without moving it', dx < 2 && dy < 2 && noteAfter.x === noteBefore.x && noteAfter.y === noteBefore.y, `offset ${dx.toFixed(1)},${dy.toFixed(1)}`)
await page.locator('.pins li').first().hover()
await page.locator('.pins li .unpin').first().click()
check('unpin removes the row and keeps the note on the canvas', (await count(page, '.pins li')) === 2 && (await count(page, `[data-item="${pinnedNew.id}"]`)) === 1)

// 10. backgrounds
for (const bg of ['dark', 'white', 'paper']) {
  await page.locator(`.toolbar button[aria-label$="background"] .swatch[data-bg="${bg}"]`).click()
  const ok = (await page.locator('.pb').getAttribute('data-bg')) === bg && (await lastBoard(page)).background === bg
  check(`background switches to ${bg} and is saved`, ok)
}

// 11. worktree picker + open + PR link
await page.locator('.toolbar button', { hasText: 'Worktree' }).click()
await page.waitForSelector('.popover .row')
check('worktree picker lists the worktrees the worker returns', (await count(page, '.popover .row')) === 2)
await page.locator('.popover .row').first().click()
saved = await lastBoard(page)
const real = saved.items.find((i) => i.worktree?.source === 'orca')
check('picking a worktree adds a linked card', real?.worktree.workspaceId === 'demo-ws-1')
await page.locator('.selbar button', { hasText: 'Open' }).click()
await page.waitForTimeout(30)
check('Open asks the worker to show that workspace', (await page.evaluate(() => window.__requests)).some((r) => r.name === 'worktree.open' && r.input.workspaceId === 'demo-ws-1'))
await page.locator('.selbar button', { hasText: 'Add PR' }).click()
await page.locator('.popover input').fill('https://github.com/acme/shop/issues/9'); await page.keyboard.press('Enter')
check('a non-PR URL is refused', (await page.locator('.popover input[aria-invalid="true"]').count()) === 1)
await page.locator('.popover input').fill('https://github.com/acme/shop/pull/24'); await page.keyboard.press('Enter')
await page.locator(`[data-item="${real.id}"] .pr`).click()
await page.waitForTimeout(30)
check('a saved PR link shows on the card and opens through Orca', (await page.evaluate(() => window.__requests)).some((r) => r.name === 'openExternal' && r.input.endsWith('/pull/24')))

// 12. export copy
await page.locator('.toolbar button', { hasText: 'Export' }).click()
await page.waitForTimeout(30)
const exported = await page.evaluate(() => window.__saved[0])
check('Export offers a .worktree-board.json without machine-local workspace ids',
  exported?.suggestedName === 'example-board.worktree-board.json' && !exported.data.includes('demo-ws-1') && exported.data.includes('/pull/24'))

// 13. reopen saved file = persisted
custom = await page.evaluate(() => window.__changes.at(-1))
const finalBoard = JSON.parse(custom)
await page.close()
page = await open('board=custom')
check('reopening the saved file restores cards, notes, lines, pins and background',
  (await count(page, '[data-item]')) === finalBoard.items.length && (await count(page, 'path.hit')) === finalBoard.edges.length &&
  (await count(page, '.pins li')) === finalBoard.pins.length && (await page.locator('.pb').getAttribute('data-bg')) === finalBoard.background)
await page.close()

// A worktree form must fit the remaining canvas even when the sidebars take most of the window.
for (const width of [390, 1000]) {
  page = await open('board=empty')
  await page.setViewportSize({ width, height: 750 })
  await page.getByRole('button', { name: 'Show Git tree', exact: true }).click()
  if (width === 390) await page.getByRole('button', { name: 'Show pins', exact: true }).click()
  else await page.getByRole('separator', { name: 'Resize Git tree' }).press('End')
  await page.getByRole('button', { name: 'Add a worktree card', exact: true }).click()
  const form = page.locator('.popover form')
  await form.getByRole('textbox', { name: 'Worktree name' }).fill('Narrow canvas')
  await form.getByRole('textbox', { name: 'Branch', exact: true }).fill('feature/narrow')
  const fits = await form.evaluate(node => {
    const popup = node.closest('.popover')
    const canvas = node.closest('.canvas').getBoundingClientRect()
    const bounds = popup.getBoundingClientRect()
    return bounds.left >= canvas.left && bounds.right <= canvas.right && popup.scrollWidth === popup.clientWidth
  })
  check(`worktree form fits the canvas without horizontal scrolling at ${width}px`, fits)
  await form.getByRole('button', { name: 'Add card' }).click()
  const created = (await lastBoard(page)).items.find(item => item.worktree?.name === 'Narrow canvas')
  check(`Add card saves the entered branch at ${width}px`,
    created?.worktree.branch === 'feature/narrow' && created.worktree.source === 'manual' && !(await form.count()))
  await page.close()
}

// 14. recipient of an exported copy
custom = exported.data
page = await open('board=custom')
check('an exported copy opens elsewhere with the card marked "Needs rebind"', (await count(page, '.badge.missing')) === 1 && (await count(page, '.note')) === 3)
await page.close()

// 15. no worker access
page = await open('board=empty&noworker=1')
check('empty board shows its hint', await page.locator('.empty').isVisible())
await page.locator('.toolbar button', { hasText: 'Worktree' }).click()
await page.waitForSelector('.popover p')
check('without worker access the picker explains it and offers a manual card', (await page.locator('.popover').innerText()).includes('by hand'))
await page.close()

// Undo and redo should record only the local edit, even when a file update arrives before it ends.
const twoNotes = JSON.parse(boards.example)
const firstMemo = twoNotes.items.find((item) => item.id === 'note-1')
twoNotes.items.push({ ...firstMemo, id: 'agent-note', x: firstMemo.x, y: firstMemo.y + 200, text: 'Agent status' })
custom = JSON.stringify(twoNotes)
page = await open('board=custom')
await page.locator('[data-item="note-1"]').dblclick()
const draft = page.locator('[data-item="note-1"] textarea')
await draft.fill('Edited locally')
const updatedNotes = structuredClone(twoNotes)
const agentMemo = updatedNotes.items.find((item) => item.id === 'agent-note')
agentMemo.text += '\nCheck completed'
await page.evaluate((text) => window.__outsideWrite(text), JSON.stringify(updatedNotes))
await draft.press('Escape')
await page.locator('.zoombar button[title="Undo (⌘Z)"]').click()
const undoText = (await lastBoard(page)).items
await page.locator('.zoombar button[title^="Redo"]').click()
const redoText = (await lastBoard(page)).items
check('undo and redo of a finished note edit keep an append received on another note during typing',
  undoText.find((item) => item.id === 'note-1').text === firstMemo.text
  && redoText.find((item) => item.id === 'note-1').text === 'Edited locally'
  && [undoText, redoText].every((items) => items.find((item) => item.id === 'agent-note').text === agentMemo.text))
await page.close()

for (const cancel of [false, true]) {
  page = await open()
  const original = JSON.parse(boards.example)
  const note = original.items.find((item) => item.id === 'note-1')
  const before = { x: note.x, y: note.y }
  const point = await center(page, '[data-item="note-1"]')
  await page.mouse.move(point.x, point.y)
  await page.mouse.down()
  await page.mouse.move(point.x + 115, point.y + 55, { steps: 5 })
  note.text += '\nAgent write during drag'
  await page.evaluate((text) => window.__outsideWrite(text), JSON.stringify(original))
  if (cancel) await page.keyboard.press('Escape')
  await page.mouse.up()
  const display = () => page.locator('.item[data-item="note-1"]').evaluate((node) => ({
    x: parseInt(node.style.left, 10), y: parseInt(node.style.top, 10), text: node.querySelector('.text').textContent
  }))
  const ended = await display()
  if (!cancel) await page.locator('.zoombar button[title="Undo (⌘Z)"]').click()
  const restored = await display()
  check(cancel ? 'cancelling a drag preserves an append received mid-drag' : 'finishing and undoing a drag preserve an append received mid-drag',
    (cancel || ended.x !== before.x) && restored.x === before.x && restored.y === before.y && restored.text === note.text)
  await page.close()
}

// 16. an agent writes the open board (D04)
page = await open()
const fileBoard = JSON.parse(boards.example)
const n1 = await center(page, '[data-item="note-1"]')
await page.mouse.move(n1.x, n1.y)
await page.mouse.down()
await page.mouse.move(n1.x + 160, n1.y + 70, { steps: 6 })
await page.mouse.up()
const movedNote = (await lastBoard(page)).items.find((item) => item.id === 'note-1')
const agentFile = structuredClone(fileBoard)
agentFile.items.find((item) => item.id === 'note-1').text += '\nagent-result'
await page.evaluate((text) => window.__outsideWrite(text), JSON.stringify(agentFile))
await page.waitForTimeout(100)
let shown = await page.locator('[data-item="note-1"] .text').innerText()
check('an agent append while a move is unsaved keeps the move and shows the agent text',
  shown.includes('agent-result') && (await page.locator('.item[data-item="note-1"]').boundingBox()).x > n1.b.x + 100)
await page.locator('.zoombar button[title="Undo (⌘Z)"]').click()
await page.waitForTimeout(100)
const undoneNote = (await lastBoard(page)).items.find((item) => item.id === 'note-1')
check('undo after the agent write moves the note back and keeps the agent text',
  undoneNote.x === fileBoard.items.find((item) => item.id === 'note-1').x && undoneNote.text.endsWith('agent-result') && movedNote.x !== undoneNote.x)

const n1b = await center(page, '[data-item="note-1"]')
await page.mouse.dblclick(n1b.x, n1b.y)
await page.waitForSelector('[data-item="note-1"] textarea')
check('double-clicking an existing note edits it instead of adding a new one', (await count(page, '.item.note')) === 1)
await page.keyboard.press('End')
await page.keyboard.type(' human-draft')
const conflictFile = structuredClone(agentFile)
conflictFile.items.find((item) => item.id === 'note-1').text = 'agent-version'
await page.evaluate((text) => window.__outsideWrite(text), JSON.stringify(conflictFile))
await page.waitForSelector('.conflict')
const panel = await page.locator('.conflict').innerText()
check('a text conflict shows the file text and the draft side by side', panel.includes('agent-version') && panel.includes('human-draft'))
check('the conflicted note closes its editor and shows the file text',
  (await count(page, '[data-item="note-1"] textarea')) === 0 && (await page.locator('.item[data-item="note-1"] .text').innerText()) === 'agent-version')
await page.screenshot({ path: `${shots}/16-conflict.png` })
await page.locator('.conflict button', { hasText: 'Use my draft' }).click()
await page.waitForTimeout(100)
const restored = (await lastBoard(page)).items.find((item) => item.id === 'note-1').text
check('"Use my draft" restores the draft as a normal edit and closes the panel',
  restored.includes('human-draft') && (await count(page, '.conflict')) === 0)
await page.locator('.zoombar button[title="Undo (⌘Z)"]').click()
await page.waitForTimeout(100)
check('undoing "Use my draft" brings back the agent text', (await lastBoard(page)).items.find((item) => item.id === 'note-1').text === 'agent-version')

// What happened in Orca: the draft is already saved when the agent replaces the text.
const n1c = await center(page, '.item[data-item="note-1"]')
await page.mouse.dblclick(n1c.x, n1c.y)
await page.waitForSelector('[data-item="note-1"] textarea')
await page.keyboard.press('End')
await page.keyboard.type(' saved-draft')
await page.evaluate(() => window.__save())
const savedFile = JSON.parse(await page.evaluate(() => window.__fileText()))
savedFile.items.find((item) => item.id === 'note-1').text = 'agent-after-save'
await page.evaluate((text) => window.__outsideWrite(text), JSON.stringify(savedFile))
await page.waitForSelector('.conflict')
check('an outside rewrite of a note whose draft was already saved opens the conflict panel',
  (await page.locator('.conflict').innerText()).includes('agent-after-save') && (await count(page, '[data-item="note-1"] textarea')) === 0)
const changesBefore = await page.evaluate(() => window.__changes.length)
await page.keyboard.type(' stray')
check('typing after that cannot overwrite the outside text',
  !(await page.evaluate((from) => window.__changes.slice(from).some((text) => text.includes('stray')), changesBefore))
  && (await page.locator('.item[data-item="note-1"] .text').innerText()) === 'agent-after-save')
const laterFile = JSON.parse(await page.evaluate(() => window.__fileText()))
laterFile.items.find((item) => item.id === 'note-1').text = 'agent-after-save\nlater-append'
await page.evaluate((text) => window.__outsideWrite(text), JSON.stringify(laterFile))
await page.waitForTimeout(100)
check('the open conflict shows a later outside write as the file text', (await page.locator('.conflict').innerText()).includes('later-append'))
const changesBeforeKeep = await page.evaluate(() => window.__changes.length)
await page.locator('.conflict button', { hasText: 'Keep file text' }).click()
await page.waitForTimeout(100)
check('"Keep file text" closes the panel without writing an older snapshot',
  (await count(page, '.conflict')) === 0
  && (await page.evaluate((from) => window.__changes.slice(from).every((text) => text.includes('later-append')), changesBeforeKeep))
  && (await page.locator('.item[data-item="note-1"] .text').innerText()).includes('later-append'))
await page.close()

// Dragging a note over the pinned-notes sidebar still ends as one saved, undoable move.
page = await open()
await page.getByRole('button', { name: 'Show pins' }).click()
const n1d = await center(page, '.item[data-item="note-1"]')
const side = await page.locator('.sidebar').boundingBox()
await page.mouse.move(n1d.x, n1d.y)
await page.mouse.down()
await page.mouse.move(side.x + 40, n1d.y + 40, { steps: 8 })
await page.mouse.up()
await page.waitForTimeout(100)
const draggedOver = (await lastBoard(page))?.items.find((item) => item.id === 'note-1')
check('a drag that ends over the sidebar is saved and can be undone',
  draggedOver && draggedOver.x !== JSON.parse(boards.example).items.find((item) => item.id === 'note-1').x
  && !(await page.locator('.zoombar button[title="Undo (⌘Z)"]').isDisabled()))
await page.close()

// 17. Git history with cat paws
page = await open('board=example&gitpage=10')
await page.locator('.toolbar button[title="Show or hide the Git history"]').click()
await page.waitForSelector('.git-row')
check('the Git button opens the history panel with a project picker and paws',
  (await page.locator('.git-project option').allInnerTexts()).join() === 'demo-shop' && (await count(page, '.paw')) > 0)
check('the first page shows 10 commits and offers older ones', (await count(page, '.git-row')) === 10 && (await count(page, '.git-more')) === 1)
// Check the native selects with a long label at the actual panel width. The entire
// decorated control, including either icon, must still open the select.
const alignedPickers = await page.locator('.git-field').evaluateAll(fields => fields.length === 2 && fields.every(field => {
  const select = field.querySelector('select')
  const original = select.value
  const longName = new Option('feature/long-project-and-branch-name-遠端分支', 'layout-check', true, true)
  select.add(longName)
  try {
    const rect = select.getBoundingClientRect()
    const [leading, arrow] = [...field.querySelectorAll('svg')].map(icon => icon.getBoundingClientRect())
    const center = box => box.y + box.height / 2
    const style = getComputedStyle(select)
    return Math.abs(center(rect) - center(arrow)) < 1 && Math.abs(center(rect) - center(leading)) < 1
      && rect.right - arrow.right >= 9 && leading.left - rect.left >= 9
      && style.textAlignLast === 'center' && style.paddingInlineStart === style.paddingInlineEnd
      && parseFloat(style.paddingInlineEnd) > rect.right - arrow.left
      && [leading, arrow].every(box => document.elementFromPoint(box.x + box.width / 2, center(box)) === select)
      && (!select.dataset.gitTool || rect.right < document.querySelector('[data-git-tool="locate"]').getBoundingClientRect().left)
  } finally {
    longName.remove()
    select.value = original
  }
}))
check('both Git pickers center their labels and icons and keep long names clear of the chevron', alignedPickers)
// Everything drawn inside the first 10 rows: dots, arms' coats and every marking segment.
const snapshot = () => page.evaluate(() => {
  const limit = 64 + 9 * 40
  const dots = [...document.querySelectorAll('.git-graph .dot')].slice(0, 10).map((dot) => `${dot.getAttribute('cx')},${dot.getAttribute('cy')}`)
  const marks = {}
  for (const arm of document.querySelectorAll('.git-graph .arm')) {
    for (const mark of arm.querySelectorAll('[data-seg]')) {
      const box = mark.getBBox()
      if (box.y + box.height > limit) continue
      const key = `${arm.dataset.key}|${arm.dataset.coat}|${mark.dataset.seg}`
      ;(marks[key] ??= []).push(mark.outerHTML)
    }
  }
  return { dots, marks }
})
const first10 = await snapshot()
await page.locator('.gitpanel').screenshot({ path: `${shots}/17-git-10.png` })
for (let i = 0; i < 9 && (await count(page, '.git-more')); i++) {
  await page.locator('.git-more').click()
  await page.waitForFunction((rows) => document.querySelectorAll('.git-row').length > rows, (i + 1) * 10)
}
const first100 = await snapshot()
await page.locator('.git-scroll').evaluate((node) => { node.scrollTop = 0 })
await page.locator('.gitpanel').screenshot({ path: `${shots}/17-git-100-top.png` })
await page.locator('.git-scroll').evaluate((node) => { node.scrollTop = 1500 })
await page.locator('.gitpanel').screenshot({ path: `${shots}/17-git-100-middle.png` })
const markKeys = Object.keys(first10.marks)
check('loading up to 100 commits keeps the first 10 rows, coats and markings identical',
  (await count(page, '.git-row')) === 100 && JSON.stringify(first100.dots) === JSON.stringify(first10.dots) && markKeys.length > 0 &&
  markKeys.every((key) => JSON.stringify(first100.marks[key]) === JSON.stringify(first10.marks[key])),
  `${markKeys.length} marked segments compared`)
const armCoats = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.git-graph .arm')].map((arm) => [arm.dataset.key, arm.dataset.coat])))
const coatsBefore = await armCoats()
await page.locator('[data-git-tool="refresh"]').click()
await page.waitForFunction(() => !document.querySelector('[data-git-tool="refresh"]').disabled)
const coatsAfter = await armCoats()
check('reloading keeps every path\'s coat', Object.keys(coatsAfter).length > 0 && Object.entries(coatsAfter).every(([key, coat]) => coatsBefore[key] === coat))
await page.locator('.git-scroll').evaluate((node) => { node.scrollTop = 0 })
// Pick the path by its paw, then later by its name beside the paw's row.
const fixPaw = page.locator('.git-graph .paw').filter({ has: page.locator('title', { hasText: 'fix/api-rate-limits' }) })
await fixPaw.click()
const gitCard = await page.locator('.git-card').innerText()
check('clicking a paw highlights its path and shows its latest commit',
  gitCard.includes('fix/api-rate-limits') && gitCard.includes('Add rate-limit budget') && (await count(page, '.git-graph .arm.dim')) > 0 &&
  (await count(page, '.git-graph .paw.on .ring')) === 1, gitCard.replace(/\n/g, ' / '))
const gitGrip = page.getByRole('separator', { name: 'Resize Git tree' })
const beforeResize = await page.locator('.gitpanel').boundingBox()
const divider = await gitGrip.boundingBox()
const dragX = divider.x + divider.width / 2
const dragY = divider.y + divider.height / 3
await page.mouse.move(dragX, dragY)
await page.mouse.down()
await page.mouse.move(dragX - 48, dragY, { steps: 5 })
await page.mouse.up()
await page.getByRole('button', { name: 'Hide Git tree', exact: true }).click()
check('collapsing the Git tree returns its space to the canvas', !(await page.locator('.gitpanel').isVisible()) &&
  (await page.locator('.canvas').boundingBox()).width === await page.locator('.pb').evaluate(node => node.clientWidth))
await page.getByRole('button', { name: 'Show Git tree', exact: true }).click()
check('reopening the Git tree restores its dragged width and selected branch',
  (await page.locator('.gitpanel').boundingBox()).width === beforeResize.width - 48 &&
  (await page.locator('.git-card').innerText()).includes('fix/api-rate-limits') && (await count(page, '.git-graph .paw.on')) === 1)
await page.locator('.git-graph .paw.on').click()
check('clicking the paw again clears the highlight', (await count(page, '.git-card')) === 0 && (await count(page, '.git-graph .dim')) === 0)
// Pick commits by their message and by their dot: the card shows the message body and changed files.
const cardText = () => page.locator('.git-card').evaluate((node) => node.textContent)
await page.locator('.git-row .t', { hasText: 'Add rate-limit budget' }).first().click()
await page.waitForSelector('.git-files li')
const budgetCard = await cardText()
check('clicking a commit message shows its body and changed files',
  budgetCard.includes('Each shop gets a budget per minute.') && budgetCard.includes('2 changed files') && budgetCard.includes('budget.ts') &&
  budgetCard.includes('fix/api-rate-limits') && (await count(page, '.git-row.on')) === 1 && (await count(page, '.git-graph .dot.on')) === 1,
  budgetCard)
await page.locator('.gitpanel').screenshot({ path: `${shots}/17-git-commit.png` })
await page.locator('.git-row .t', { hasText: /^Merge / }).first().click()
await page.waitForFunction(() => /changed file/.test(document.querySelector('.git-card')?.textContent ?? ''))
const mergeCard = await cardText()
check('a merge commit is marked and lists what it brought in', mergeCard.includes('merge') && (await count(page, '.git-files li')) > 0, mergeCard)
const dotRow = await page.locator('.git-graph .dot').nth(6).getAttribute('data-row')
await page.locator('.git-graph .dot').nth(6).click()
check('clicking a commit dot picks the same commit as its message',
  (await page.locator('.git-row.on').getAttribute('data-row')) === dotRow && (await count(page, '.git-card')) === 1)
await page.locator('.git-row.on .t').click()
check('picking the same commit again clears the highlight', (await count(page, '.git-card')) === 0 && (await count(page, '.git-row.on')) === 0)
// A commit at the bottom of the list stays in view when the card opens below it.
// It must be a commit not read yet, so its card first says "Reading" and then grows with the details;
// a shorter window leaves the card little room.
await page.setViewportSize({ width: 1280, height: 560 })
const lastVisible = await page.evaluate(() => {
  const read = window.__requests.filter((r) => r.name === 'git.commit').map((r) => r.input.hash.slice(0, 7))
  const box = document.querySelector('.git-scroll').getBoundingClientRect()
  const rows = [...document.querySelectorAll('.git-row')].filter((row) =>
    row.getBoundingClientRect().bottom <= box.bottom && !read.some((hash) => row.querySelector('.t').title.includes(hash)))
  return rows.at(-1).dataset.row
})
await page.locator(`.git-row[data-row="${lastVisible}"] .t`).click()
await page.waitForFunction(() => /changed file/.test(document.querySelector('.git-card')?.textContent ?? ''))
check('a commit picked at the bottom of the list stays in view above the card', await page.evaluate(() => {
  const box = document.querySelector('.git-scroll').getBoundingClientRect()
  const row = document.querySelector('.git-row.on').getBoundingClientRect()
  return row.top >= box.top && row.bottom <= box.bottom
}), `row ${lastVisible}`)
await page.locator('.git-row.on .t').click()
await page.setViewportSize({ width: 1280, height: 760 })
await page.locator('.git-scroll').evaluate((node) => { node.scrollTop = 0 })
const requested = (await page.evaluate(() => window.__requests)).filter((r) => r.name === 'git.commit').map((r) => r.input.hash)
check('each commit\'s details are read only once', requested.length >= 2 && new Set(requested).size === requested.length, `${requested.length} requests`)
await page.getByRole('button', { name: 'Local branch · fix/api-rate-limits', exact: true }).first().click()
for (const bg of ['paper', 'white', 'dark']) {
  await page.locator(`.toolbar button[title="${bg === 'paper' ? 'Warm paper' : bg === 'white' ? 'White' : 'Dark'} background"]`).click()
  await page.waitForTimeout(80)
  await page.screenshot({ path: `${shots}/17-git-${bg}.png` })
}
const lineColor = await page.evaluate(() => getComputedStyle(document.querySelector('.gitpanel')).getPropertyValue('--paw-line').trim())
check('on the dark background outlines turn light and coats keep their colours',
  lineColor === '#d8cec2' && (await page.locator('.git-graph .arm rect[fill]').first().getAttribute('fill')).startsWith('#'))
await page.locator('.gitpanel button[title="Hide Git history"]').click()
check('the history panel hides again', !(await page.locator('.gitpanel').isVisible()))
await page.close()
page = await open('board=example&noworker=1')
await page.locator('.toolbar button[title="Show or hide the Git history"]').click()
check('without worker access the history panel explains why', (await page.locator('.gitpanel .git-status').innerText()).includes('not available'))
await page.close()

// A pending merge parent occupies a lane before a separate branch appears on the first page.
page = await open('board=example&gitpage=2')
await page.evaluate(() => {
  const commit = (n, subject, parents = []) => ({
    hash: String(n).padStart(40, '0'), parents, subject, refs: [], author: 'Mia', time: 1700000000
  })
  const main = commit(1, 'Main parent')
  const feature = commit(2, 'Feature parent')
  const other = commit(3, 'Separate branch')
  const merge = commit(4, 'Merge feature', [main.hash, feature.hash])
  other.refs = ['refs/heads/separate']
  window.__GIT_HISTORY__ = [merge, other, feature, main]
  window.__GIT_DETAILS__[other.hash] = { hash: other.hash, body: '', files: [], filesTotal: 0 }
})
await page.locator('.toolbar button[title="Show or hide the Git history"]').click()
await page.locator('.git-row[data-row="1"] .t').click()
const separateCommit = (await cardText()).includes('Separate branch')
await page.locator('.git-graph .dot[data-row="1"]').click()
check('a commit remains selectable after a pending merge lane', separateCommit && (await count(page, '.git-card')) === 0)
await page.evaluate(() => {
  window.__GIT_VERSION__ = 'advanced'
  const [tip] = window.__GIT_HISTORY__
  window.__GIT_HISTORY__.unshift({ ...tip, hash: '5'.padStart(40, '0'), subject: 'New tip', parents: [tip.hash] })
})
await page.locator('.git-more').click()
await page.locator('.git-problem').waitFor()
check('a changed history preserves the current rows and asks for reload',
  (await count(page, '.git-row')) === 2 && await page.locator('.git-more').isDisabled()
  && (await page.locator('.git-problem').innerText()).includes('Reload history'))
await page.locator('[data-git-tool="refresh"]').click()
await page.waitForFunction(() => !document.querySelector('[data-git-tool="refresh"]').disabled)
check('reloading after a branch moves shows the new tip and clears the warning',
  (await page.locator('.git-row .t').first().innerText()) === 'New tip' && (await count(page, '.git-problem')) === 0)
await page.close()

page = await open()
await page.evaluate(() => {
  const hash = (n) => n.toString(16).padStart(40, '0')
  window.__GIT_HISTORY__ = Array.from({ length: 550 }, (_, row) => ({
    hash: hash(550 - row), parents: row === 549 ? [] : [hash(549 - row)],
    subject: `History row ${row + 1}`, refs: row ? [] : ['refs/heads/main'], author: 'Mia', time: 1700000000
  }))
  const picked = window.__GIT_HISTORY__[525]
  window.__GIT_DETAILS__[picked.hash] = { hash: picked.hash, body: '', files: [], filesTotal: 0 }
})
await page.locator('.toolbar button[title="Show or hide the Git history"]').click()
for (let rows = 50; rows < 550; rows += 50) {
  await page.locator('.git-more').evaluate((button) => button.click())
  await page.waitForFunction((expected) => document.querySelectorAll('.git-row').length === expected, rows + 50)
}
await page.locator('.git-row[data-row="525"] .t').evaluate((button) => button.click())
await page.locator('[data-git-tool="refresh"]').click()
await page.waitForFunction(() => !document.querySelector('[data-git-tool="refresh"]').disabled)
check('reloading 550 commits keeps the full history and its selected commit',
  (await count(page, '.git-row')) === 550 && (await cardText()).includes('History row 526'))
await page.close()

// 18. Coat review sheet: look-alike pairs side by side on three backgrounds, full and half size
page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 })
page.on('pageerror', (error) => errors.push(error.message))
await page.goto(`${base}coat-review.html`)
await page.waitForSelector('body[data-ready="true"]')
const review = await page.evaluate(() => [...document.querySelectorAll('.cell')].map((cell) => ({
  dense: cell.dataset.dense === 'true',
  filtered: cell.querySelectorAll('.arms [filter], .paws [filter]').length,
  coats: [...cell.querySelectorAll('.arm')].map((arm) => arm.dataset.coat).join()
})))
check('the coat review draws 12 sheets; dense ones have no grain or pencil filters, detailed ones do',
  review.length === 12 && review.every((cell) => (cell.dense ? cell.filtered === 0 : cell.filtered > 0)) &&
  review.every((cell) => cell.coats === 'calico,white,tuxedo,black,gray,ginger'), JSON.stringify(review[0]))
await page.screenshot({ path: `${shots}/18-coat-review.png`, fullPage: true })
await page.close()

// Shared and diverged refs on a single lane, including a remote-only ref below the paw.
page = await open('board=example&locale=zh-Hant')
await page.evaluate(() => {
  const rows = window.__GIT_HISTORY__.slice(0, 4)
  const names = [
    ['HEAD', 'refs/heads/topic', 'refs/remotes/origin/topic', 'refs/remotes/origin/HEAD'],
    [], ['refs/heads/review'], ['refs/remotes/origin/main']
  ]
  window.__GIT_HISTORY__ = rows.map((row, i) => ({ ...row, parents: rows[i + 1] ? [rows[i + 1].hash] : [], refs: names[i] }))
})
await page.locator('.toolbar button[title="Show or hide the Git history"]').click()
await page.waitForSelector('.git-row.current')
const panelBox = await page.locator('.gitpanel').boundingBox()
const graphBox = await page.locator('.git-scroll').boundingBox()
const toolsFit = await page.locator('[data-git-tool]').evaluateAll(buttons =>
  buttons.every(btn => btn.getBoundingClientRect().height >= 24 && btn.getBoundingClientRect().height <= 25))
check('the graph begins within 60px of the panel top with six compact controls', graphBox.y - panelBox.y <= 60 && toolsFit)
const refRows = page.locator('.git-row')
const cloud = refRows.nth(0).locator('[data-kind="upstream"]')
check('current and upstream share a row; local-only and remote-only refs label their own rows',
  await refRows.nth(0).locator('.git-badge').count() === 2 &&
  await refRows.nth(0).locator('[data-kind="current"]').innerText() === 'topic' &&
  await cloud.innerText() === '' && (await cloud.getAttribute('aria-label')).includes('origin/topic') &&
  await refRows.nth(1).locator('.git-badge').count() === 0 &&
  await refRows.nth(2).locator('[data-kind="local"]').innerText() === 'review' &&
  await refRows.nth(3).locator('[data-kind="remote"]').innerText() === 'origin/main')
await cloud.hover()
const refHelp = page.getByRole('tooltip', { name: /origin\/topic/ })
await refHelp.hover()
await page.mouse.move(700, 300)
await cloud.focus()
const helpVisible = await refHelp.isVisible()
await page.keyboard.press('Escape')
check('remote badge help gives the full ref on hover and focus; Escape keeps focus without executing Git',
  helpVisible && !await refHelp.isVisible() && await cloud.evaluate(button => button === document.activeElement) &&
  await page.evaluate(() => !window.__requests.some(r => r.name === 'git.action')))
await page.close()

// Locale belongs to the Orca frame. Exercise the actual toolbar with mouse and keyboard.
for (const [locale, fetchName] of [['en', 'Fetch'], ['zh-TW', 'Fetch · 擷取'], ['zh-Hans', 'Fetch · 获取'], ['ja', 'Fetch（フェッチ）']]) {
  page = await open('board=example&locale=' + locale)
  await page.locator('.toolbar button[title="Show or hide the Git history"]').click()
  await page.waitForSelector('.git-row')
  const controls = page.locator('[data-git-tool]')
  const failures = []
  let accessible = await controls.count() === 6 && await page.locator('[data-git-tool="fetch"]').getAttribute('aria-label') === fetchName
  for (const control of await controls.all()) {
    await control.hover()
    const tip = page.locator('#' + await control.getAttribute('aria-describedby'))
    const text = await tip.innerText()
    const bounds = await tip.boundingBox()
    const panel = await page.locator('.gitpanel').boundingBox()
    const key = await control.getAttribute('data-git-tool')
    if (!text || !await tip.isVisible() || bounds.x < panel.x || bounds.x + bounds.width > panel.x + panel.width) failures.push(key + ' bounds ' + JSON.stringify(bounds))
    await tip.hover()
    if (!await tip.isVisible()) failures.push(key + ' pointer')
    await page.mouse.move(600, 300)
    await control.focus()
    if (!await tip.isVisible()) failures.push(key + ' focus')
    await page.keyboard.press('Escape')
    if (await tip.isVisible() || !await control.evaluate(el => document.activeElement === el)) failures.push(key + ' Escape')
    await control.evaluate(el => el.blur())
  }
  check(locale + ' has six readable hover and focus tips; Escape dismisses without acting',
    accessible && !failures.length && await page.evaluate(() => !window.__requests.some(r => r.name === 'git.action')), failures.join(', '))
  for (const action of ['fetch', 'pull', 'push']) await page.locator('[data-git-tool="' + action + '"]').click()
  await page.waitForFunction(() => !document.querySelector('[data-git-tool="refresh"]').disabled)
  check(locale + ' sends the three explicit actions to the selected Git project', await page.evaluate(() =>
    window.__requests.filter(r => r.name === 'git.action').map(r => r.input.projectId + ':' + r.input.action).join(',') === 'demo-shop:fetch,demo-shop:pull,demo-shop:push'))
  await page.close()
}

for (const [locale, boxName, noteName] of [
  ['en', 'Card box', 'Sticky note'], ['zh-Hant', '框選成卡片盒', '新增便利貼'],
  ['zh', '框选为卡片盒', '新增便签'], ['ja', '枠でまとめる', '付箋を追加']
]) {
  page = await open('board=empty&locale=' + locale)
  const group = page.getByRole('button', { name: boxName, exact: true })
  const note = page.getByRole('button', { name: noteName, exact: true })
  await group.hover()
  const tip = page.locator('.board-tip')
  const description = await page.locator('#' + await group.getAttribute('aria-describedby')).textContent()
  const mouseHelp = await tip.innerText()
  await tip.hover()
  const stayedOpen = await tip.isVisible()
  await page.mouse.move(5, 90)
  await group.focus()
  const keyboardHelp = await tip.innerText()
  await page.keyboard.press('Escape')
  check(locale + ' creation controls explain writing vs grouping on hover and focus',
    await note.isVisible() && stayedOpen && keyboardHelp === mouseHelp && mouseHelp.includes(description) &&
    !await tip.isVisible() && await group.evaluate(el => el === document.activeElement))
  await group.press('Enter')
  check(locale + ' group button arms a one-shot frame tool', await group.getAttribute('aria-pressed') === 'true' &&
    await page.locator('.box-hint').isVisible())
  await page.keyboard.press('Escape')
  check(locale + ' Escape leaves the board empty', await group.getAttribute('aria-pressed') === 'false' && !await count(page, '.card-box'))
  await group.click()
  await note.click()
  check(locale + ' choosing a sticky exits frame mode', await group.getAttribute('aria-pressed') === 'false' && await count(page, 'textarea') === 1)
  await page.close()
}

// Exercise the complete box gesture on a small, pre-existing format-1 board.
const seed = JSON.parse(boards.example)
seed.items.forEach((item, index) => Object.assign(item, { x: index * 165, y: 0, w: 140, h: 92 }))
custom = JSON.stringify(seed)
page = await open('board=custom')
async function drag(p, from, to) {
  await p.mouse.move(from.x, from.y)
  await p.mouse.down()
  await p.mouse.move(to.x, to.y, { steps: 8 })
  await p.mouse.up()
}
const firstCard = (await center(page, '.card[data-item="wt-1"]')).b
const lastCard = (await center(page, '.note[data-item="note-1"]')).b
await page.getByRole('button', { name: 'Card box', exact: true }).click()
await drag(page, { x: firstCard.x - 20, y: firstCard.y - 45 },
  { x: lastCard.x + lastCard.width + 20, y: lastCard.y + lastCard.height + 20 })
saved = await lastBoard(page)
const box = saved.items.find((item) => item.kind === 'box')
check('draw a box around three existing cards', await page.locator('[data-tool=box]').getAttribute('aria-pressed') === 'false' && box && saved.items.filter((item) => item.boxId === box.id).length === 3)
await page.getByRole('button', { name: 'Rename', exact: true }).click()
await page.getByRole('textbox', { name: 'Box name' }).fill('登入流程')
await page.keyboard.press('Enter')
await page.getByRole('button', { name: 'Violet', exact: true }).click()
const grip = await center(page, '.box-resize')
await drag(page, grip, { x: grip.x + 32, y: grip.y + 12 })
const resized = (await lastBoard(page)).items.find((item) => item.id === box.id)
check('rename, recolor and resize a box', resized.text === '登入流程' && resized.color === 'violet' && resized.w === box.w + 32)

async function pullAnnotation(p, downward = 125) {
  const handle = await center(p, '.handle[data-handle="bottom"]')
  await drag(p, handle, { x: handle.x, y: handle.y + downward })
  return p.getByRole('textbox', { name: 'Note text' })
}
let annotationDraft = await pullAnnotation(page)
check('pulling the bottom handle focuses a new linked sticky', await annotationDraft.evaluate((area) => area === document.activeElement))
await page.keyboard.press('Escape')
check('leaving a blank annotation removes its note and edge', await count(page, '.note') === 1 && await count(page, 'path.hit') === 2)
await page.locator('.box-title').click()
const bottom = await center(page, '.handle[data-handle="bottom"]')
await page.mouse.move(bottom.x, bottom.y)
await page.mouse.down()
await page.mouse.move(bottom.x, bottom.y + 100)
await page.keyboard.press('Escape')
await page.mouse.up()
check('Esc during a bottom drag creates no annotation', await count(page, '.note') === 1 && await count(page, 'textarea') === 0)
annotationDraft = await pullAnnotation(page)
await annotationDraft.fill('等設計確認錯誤訊息')
await page.keyboard.press('Escape')
saved = await lastBoard(page)
const annotation = saved.items.find((item) => item.text === '等設計確認錯誤訊息')
const annotationEdge = saved.edges.find((edge) => edge.from === box.id && edge.to === annotation.id)
check('a box annotation is an independent note and a bottom-to-top reference',
  !annotation.boxId && annotationEdge.kind === 'refs' && annotationEdge.fromSide === 'bottom' && annotationEdge.toSide === 'top')
await page.keyboard.press('Control+z')
check('one undo removes the note and line together', await count(page, '.note') === 1 && await count(page, 'path.hit') === 2)
await page.keyboard.press('Control+Shift+z')
const title = await center(page, '.box-title')
const lineBefore = await page.locator(`path.hit[data-edge="${annotationEdge.id}"]`).getAttribute('d')
await drag(page, title, { x: title.x + 55, y: title.y - 65 })
const translated = await lastBoard(page)
check('moving the box carries all three members and updates its line to the stationary outside note',
  translated.items.every((item) => {
    const prior = saved.items.find((candidate) => candidate.id === item.id)
    const moves = item.id === box.id || item.boxId === box.id
    return item.x === prior.x + (moves ? 55 : 0) && item.y === prior.y - (moves ? 65 : 0)
  }) && lineBefore !== await page.locator(`path.hit[data-edge="${annotationEdge.id}"]`).getAttribute('d'))
await page.locator('.toolbar button', { hasText: 'Export' }).click()
custom = await page.evaluate(() => window.__saved.at(-1).data)
await page.close()
page = await open('board=custom')
check('export and reopen restore box title, membership, notes and links',
  await page.locator('.box-title').innerText() === '登入流程' && JSON.stringify(JSON.parse(custom).items) === JSON.stringify(translated.items) &&
  await count(page, 'path.hit') === translated.edges.length)
await page.locator('.box-title').click()
await page.getByRole('button', { name: 'Ungroup' }).click()
const loose = await lastBoard(page)
check('dissolving leaves cards in place and removes only box links',
  loose.items.length === 4 && loose.items.every((item) => !item.boxId && translated.items.find((prior) => prior.id === item.id).x === item.x) &&
  loose.edges.length === 2 && loose.edges.every((edge) => edge.from !== box.id && edge.to !== box.id))
await page.close()

custom = readFileSync(`${repo}/fixtures/card-boxes.worktree-board.json`, 'utf8')
for (const background of ['paper', 'white', 'dark']) {
  page = await open('board=custom')
  await page.locator(`.toolbar .swatch[data-bg="${background}"]`).click()
  await page.mouse.move(8, 80)
  const file = background === 'paper' ? 'card-boxes.png' : `card-boxes-${background}.png`
  await page.screenshot({ path: `${shots}/${file}` })
  if (background === 'paper') {
    const boxes = page.locator('.card-box')
    const first = await boxes.nth(0).boundingBox()
    const last = await boxes.nth(1).boundingBox()
    const clip = { x: first.x - 24, y: first.y - 24,
      width: last.x + last.width - first.x + 48, height: Math.max(first.height, last.height) + 48 }
    await page.screenshot({ path: `${shots}/boxes-coral-green.png`, clip })
    await boxes.nth(0).locator('.box-title').click()
    await page.getByRole('button', { name: 'Violet', exact: true }).click()
    await boxes.nth(1).locator('.box-title').click()
    await page.getByRole('button', { name: 'Pink', exact: true }).click()
    await page.mouse.click(8, 80)
    await page.screenshot({ path: `${shots}/boxes-violet-coral.png`, clip })
  }
  let minText = Infinity
  let minLine = Infinity
  let matchingSwatches = true
  let layeredBoxes = true
  for (const selector of ['.card-box[data-item="box-1"] .box-title', '.note[data-item="note-2"]']) {
    const item = page.locator(selector)
    await item.click()
    for (const swatch of await page.locator('.selbar .swatch').all()) {
      await swatch.click()
      const result = await item.evaluate((element) => {
        const style = getComputedStyle(element)
        const swatch = document.querySelector('.selbar .btn.on .swatch')
        const ctx = document.createElement('canvas').getContext('2d')
        // Composite the translucent box wash over the actual canvas before measuring the line.
        function pixel(...layers) {
          ctx.clearRect(0, 0, 1, 1)
          for (const color of layers) {
            ctx.fillStyle = color
            ctx.fillRect(0, 0, 1, 1)
          }
          return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3)
        }
        function luminance(...layers) {
          const rgb = pixel(...layers).map((channel) => {
            const c = channel / 255
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
          })
          return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
        }
        const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        const canvas = getComputedStyle(document.querySelector('.canvas')).backgroundColor
        const box = getComputedStyle(document.querySelector('.card-box[data-item="box-1"]'))
        const line = getComputedStyle(document.querySelector('.line.refs')).stroke
        const backdrop = pixel(canvas)
        const distance = (color) => Math.max(...pixel(canvas, color).map((value, i) => Math.abs(value - backdrop[i])))
        const wash = distance(box.backgroundColor)
        const rim = distance(box.borderTopColor)
        return {
          layered: !element.matches('.box-title') || (wash > 0 && wash < rim && rim < distance(style.backgroundColor)),
          match: style.backgroundColor === getComputedStyle(swatch).backgroundColor,
          text: contrast(luminance(style.color), luminance(style.backgroundColor)),
          line: contrast(luminance(line), luminance(canvas, box.backgroundColor))
        }
      })
      minText = Math.min(minText, result.text)
      minLine = Math.min(minLine, result.line)
      matchingSwatches = matchingSwatches && result.match
      layeredBoxes = layeredBoxes && result.layered
    }
  }
  check(`${background}: five matching swatches, subtle box fills, distinct titles and readable links`,
    matchingSwatches && layeredBoxes && minText >= 4.5 && minLine >= 3,
    `min text ${minText.toFixed(2)}:1, min line over box ${minLine.toFixed(2)}:1`)
  let paperMatches = true
  for (const id of ['box-1', 'note-2']) {
    const box = id.startsWith('box')
    const object = page.locator(box ? `[data-item="${id}"] .box-title` : `.note[data-item="${id}"]`)
    await object.click()
    const group = page.getByRole('group', { name: 'Paper colors', exact: true })
    const choices = group.getByRole('button')
    const hexes = ['#FFF9B9', '#F0DEDF', '#C3DFDA', '#A3C5E7', '#BCD474', '#DF7399', '#F8CD57', '#E79261']
    paperMatches &&= await choices.count() === hexes.length
    for (const [index, hex] of hexes.entries()) {
      const choice = choices.nth(index)
      const label = await choice.getAttribute('aria-label')
      await choice.hover()
      paperMatches &&= label.endsWith(hex) && await group.locator('small').innerText() === label
      if (index === 0) await choice.press('Enter')
      else if (index === 1) await page.keyboard.press('Space')
      else await choice.click()
      if (index < 2) {
        paperMatches &&= await choice.evaluate((node) => document.activeElement === node)
        if (index === 0) await page.keyboard.press('Tab')
      }
      const actual = await object.evaluate((element) => {
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.fillStyle = getComputedStyle(element).backgroundColor
        ctx.fillRect(0, 0, 1, 1)
        return '#' + [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3)
          .map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()
      })
      const stored = (await lastBoard(page)).items.find((item) => item.id === id).color
      paperMatches &&= stored === hex && (box && background === 'dark' ? actual !== hex : actual === hex)
      paperMatches &&= await choice.getAttribute('aria-pressed') === 'true' &&
        await group.locator('[aria-pressed="true"]').count() === 1
      if (background === 'paper' && box && hex === '#A3C5E7') {
        await page.locator('.selbar').screenshot({ path: `${shots}/post-it-palette.png` })
      }
    }
    await choices.last().click() // choosing the current color should not add an undo step
    await page.keyboard.press('Control+z')
    paperMatches &&= (await lastBoard(page)).items.find((item) => item.id === id).color === hexes.at(-2)
    await page.keyboard.press('Control+Shift+z')
    paperMatches &&= (await lastBoard(page)).items.find((item) => item.id === id).color === hexes.at(-1)
  }
  check(`${background}: eight inline common colors apply and save on boxes and notes by mouse and keyboard`, paperMatches)
  if (background === 'paper') {
    await page.setViewportSize({ width: 550, height: 760 })
    // Allow the editor's ResizeObserver to position the wrapped toolbar.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    const group = page.getByRole('group', { name: 'Paper colors' })
    const canvas = await page.locator('.canvas').boundingBox()
    const rects = await group.getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().toJSON()))
    check('all eight common colors fit inside a narrow canvas', rects.length === 8 && rects.every((r) =>
      r.left >= canvas.x && r.right <= canvas.x + canvas.width && r.top >= 0 && r.bottom <= canvas.height))
  }
  await page.close()
}
page = await open('board=custom')
const outsideNote = await center(page, '.note[data-item="note-2"]')
const receiver = page.locator('.card-box[data-item="box-2"]')
const receiverRect = await receiver.boundingBox()
const inside = { x: receiverRect.x + receiverRect.width / 2, y: receiverRect.y + receiverRect.height / 2 }
await page.mouse.move(outsideNote.x, outsideNote.y)
await page.mouse.down()
await page.mouse.move(inside.x, inside.y, { steps: 10 })
const boxHighlighted = await receiver.evaluate(node => node.classList.contains('drop-target'))
await page.mouse.up()
check('dragging a loose sticky into the box previews and saves its membership',
  boxHighlighted && (await lastBoard(page)).items.find(item => item.id === 'note-2').boxId === 'box-2')
await drag(page, inside, outsideNote)
check('dragging a sticky back out releases it',
  !(await lastBoard(page)).items.find(item => item.id === 'note-2').boxId)
await page.close()
page = await open('board=custom')
// A drop inside tinted space can create an annotation even when the source is inside a box.
await page.locator('.card[data-item="wt-1"]').click()
let handle = await center(page, '.handle[data-handle="bottom"]')
// End in the empty strip to the right of the worktree, away from its two sibling notes.
const boxBody = await page.locator('.card-box[data-item="box-1"]').boundingBox()
await drag(page, handle, { x: boxBody.x + boxBody.width - 4, y: handle.y + 36 })
await page.getByRole('textbox', { name: 'Note text' }).fill('卡片註解')
await page.keyboard.press('Escape')
const cardDraft = (await lastBoard(page)).items.find((item) => item.text === '卡片註解')
check('a worktree creates a reference note inside its box', cardDraft.boxId === 'box-1' &&
  (await lastBoard(page)).edges.some((edge) => edge.from === 'wt-1' && edge.to === cardDraft.id && edge.kind === 'refs'))
await page.locator('.note[data-item="note-1"]').click()
annotationDraft = await pullAnnotation(page, 110)
await annotationDraft.fill('便貼註解')
await page.keyboard.press('Escape')
saved = await lastBoard(page)
const noteDraft = saved.items.find((item) => item.text === '便貼註解')
check('a sticky creates a linked annotation outside its box', !noteDraft.boxId &&
  saved.edges.some((edge) => edge.from === 'note-1' && edge.to === noteDraft.id && edge.kind === 'refs'))
await page.close()

// screenshots for the README: example board, note selected, three backgrounds
for (const bg of ['paper', 'dark', 'white']) {
  custom = boards.example.replace('"background": "paper"', `"background": "${bg}"`)
  page = await open('board=custom')
  const nn = await center(page, '[data-item="note-1"]')
  await page.mouse.click(nn.x, nn.y)
  await page.mouse.move(10, 400)
  await page.screenshot({ path: `${shots}/preview-${bg}.png` })
  await page.close()
}
check('no page errors', errors.length === 0, errors.join(' | '))
await browser.close(); server.close()
const failed = results.filter((r) => !r.ok).length
console.log(`${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
