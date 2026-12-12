// All editor CSS. The board's own background (white, paper, dark) drives every colour, so a board
// looks the same on any Orca theme and a shared file opens as its author left it.
import { POST_IT_COLORS } from './model'

export const STYLES = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; overflow: hidden; }
body { font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }

.pb {
  --bg: #f6f3ec; --dot: #d6cfbf; --surface: #fffdf8; --surface-2: #f1ece2; --border: #e2dacb;
  --border-strong: #cfc5b3; --text: #2b2722; --muted: #71685d; --accent: #ac4932; --on-accent: #fffaf5;
  --accent-soft: rgba(172, 73, 50, 0.12); --ref: #776d64; --shadow: 0 1px 2px rgba(43, 39, 34, 0.08), 0 4px 14px rgba(43, 39, 34, 0.06);
  --note-chip-yellow: #e7bd84; --note-chip-green: #aabea1; --note-chip-blue: #9cb8c6; --note-chip-pink: #d5aaa4; --note-chip-violet: #bbaec8;
  --box-ink: #302b28; --box-title-strength: 100%; --box-rim: 27%; --box-wash: 8%;
  --note-yellow: #f8e9c8; --note-green: #e1e9d9; --note-blue: #dce8ec; --note-pink: #f2dcd7; --note-violet: #e9e2ed;
  --note-text: #2b2722;
  display: grid; grid-template-columns: 0 1fr 248px; height: 100vh; color: var(--text); background: var(--bg);
}
.pb > .gitpanel { grid-column: 1; } .pb > .canvas { grid-column: 2; } .pb > .sidebar { grid-column: 3; }
.pb[data-git="open"] { grid-template-columns: 380px 1fr 248px; }
.pb[data-bg="white"] {
  --bg: #ffffff; --dot: #d5d8dd; --surface: #ffffff; --surface-2: #f4f5f7; --border: #e3e5e8;
  --border-strong: #cdd1d6; --text: #1f2328; --muted: #6b7280;
}
.pb[data-bg="dark"] {
  color-scheme: dark;
  --bg: #1c1b19; --dot: #3b3934; --surface: #262522; --surface-2: #302e2a; --border: #3a3833;
  --border-strong: #4c4943; --text: #ece7de; --muted: #b0a79c; --accent: #e59879; --on-accent: #271d18;
  --accent-soft: rgba(229, 152, 121, 0.16); --ref: #b0a79c; --shadow: 0 1px 2px rgba(0,0,0,0.4), 0 4px 14px rgba(0,0,0,0.3);
  --note-chip-yellow: #705334; --note-chip-green: #4c5e49; --note-chip-blue: #445d6b; --note-chip-pink: #6d5054; --note-chip-violet: #5e536b;
  --box-ink: #fff3e4; --box-title-strength: 42%;
  --note-yellow: #4c3e2f; --note-green: #364435; --note-blue: #32434c; --note-pink: #503b3c; --note-violet: #423a4a;
  --note-text: #ece7de;
}
.pb[data-sidebar="closed"] { grid-template-columns: 0 1fr 0; }
.pb[data-git="open"][data-sidebar="closed"] { grid-template-columns: 380px 1fr 0; }
.pb[data-sidebar="closed"] .sidebar { display: none; }

button { font: inherit; color: inherit; }
.canvas { position: relative; overflow: hidden; outline: none; touch-action: none; cursor: default;
  background-color: var(--bg); background-image: radial-gradient(circle, var(--dot) 1.1px, transparent 1.4px); }
.canvas.panning { cursor: grabbing; }
.canvas.connecting { cursor: crosshair; }
.canvas.drawing-box, .canvas.drawing-box .item, .canvas.drawing-box .box-title { cursor: crosshair; }
.world { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.edges { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; }
.edges path.line { fill: none; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.edges path.line.blocks { stroke: var(--accent); }
.edges path.line.refs { stroke: var(--ref); stroke-dasharray: 5 4; }
.edges path.line.selected { stroke-width: 2.6; }
.edges path.hit { fill: none; stroke: transparent; stroke-width: 14; vector-effect: non-scaling-stroke; pointer-events: stroke; cursor: pointer; }
.edges path.preview { fill: none; stroke: var(--accent); stroke-width: 1.6; stroke-dasharray: 4 4; vector-effect: non-scaling-stroke; }
.edges path.preview.snapped { stroke-dasharray: none; }
.edges circle.preview-end { fill: var(--accent); }

.edge-label { position: absolute; transform: translate(-50%, -50%); padding: 1px 7px; border-radius: 999px;
  font-size: 11px; font-weight: 600; letter-spacing: 0.01em; cursor: pointer; white-space: nowrap; user-select: none; }
.edge-label.blocks { background: var(--accent); color: var(--on-accent); }
.edge-label.refs { background: var(--surface); color: var(--ref); border: 1px solid var(--border); }
.edge-label.selected { box-shadow: 0 0 0 2px var(--bg), 0 0 0 3.5px var(--accent); }

.item { position: absolute; border-radius: 8px; user-select: none; }
[data-color="yellow"] { --box-color: #ebbf60; --note-color: var(--note-yellow); --note-chip: var(--note-chip-yellow); }
[data-color="green"] { --box-color: #67d572; --note-color: var(--note-green); --note-chip: var(--note-chip-green); }
[data-color="blue"], .box-outline { --box-color: #53b1f3; --note-color: var(--note-blue); --note-chip: var(--note-chip-blue); }
[data-color="pink"] { --box-color: #f17d71; --note-color: var(--note-pink); --note-chip: var(--note-chip-pink); }
[data-color="violet"] { --box-color: #c18bfd; --note-color: var(--note-violet); --note-chip: var(--note-chip-violet); }
${POST_IT_COLORS.map(({ hex }) => `[data-color="${hex}"] { --box-color: ${hex}; --note-color: ${hex}; --note-chip: ${hex}; --note-text: #302b28; }`).join('\n')}
.card-box, .box-outline { pointer-events: none; border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--box-color) var(--box-rim), var(--bg));
  background: color-mix(in srgb, var(--box-color) var(--box-wash), transparent); }
.box-title, .selbar[data-kind="box"] .swatch[data-color] {
  background: color-mix(in srgb, var(--box-color) var(--box-title-strength), var(--bg)); }
.box-title { display: block; pointer-events: auto; cursor: grab; overflow: hidden; white-space: nowrap;
  text-overflow: ellipsis; color: var(--box-ink); font-weight: 650; padding: 4px 10px; border-radius: 4px 4px 0 0; }
.box-outline { position: absolute; border-style: dashed; }
.box-resize { position: absolute; transform: translate(-50%, -50%); width: 15px; height: 15px;
  background: var(--surface); border: 2px solid var(--accent); border-radius: 3px; cursor: nwse-resize; pointer-events: auto; }
.item.selected { box-shadow: 0 0 0 2px var(--accent) !important; }
.item.drop-target { box-shadow: 0 0 0 2px var(--accent), 0 0 0 8px var(--accent-soft) !important; }
.item.flash { animation: flash 1.1s ease-out; }
@keyframes flash { 0% { box-shadow: 0 0 0 0 var(--accent); } 30% { box-shadow: 0 0 0 10px var(--accent-soft); } 100% { box-shadow: var(--shadow); } }

.note { padding: 14px 16px; color: var(--note-text); background: var(--note-color, var(--note-yellow)); box-shadow: var(--shadow); cursor: grab; }
.note .text { height: 100%; overflow: hidden; white-space: pre-wrap; word-break: break-word; font-size: 14px; line-height: 1.45; }
.note .text.placeholder { opacity: 0.45; }
.note textarea { width: 100%; height: 100%; border: 0; outline: 0; resize: none; padding: 0; margin: 0;
  background: transparent; color: inherit; font: inherit; font-size: 14px; line-height: 1.45; cursor: text; }
.note .pin { position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; border: 0; border-radius: 6px;
  background: transparent; cursor: pointer; opacity: 0; display: grid; place-items: center; color: var(--note-text); }
.note:hover .pin, .note.selected .pin { opacity: 0.45; }
.note .pin:hover { opacity: 0.9 !important; background: rgba(0,0,0,0.06); }
.note.pinned .pin { opacity: 1; color: var(--accent); }

.card { background: var(--surface); border: 1px solid var(--border-strong); box-shadow: var(--shadow); cursor: grab;
  display: grid; grid-template-columns: 40px 1fr; align-items: center; padding: 12px 14px 12px 6px; }
.card .glyph { color: var(--muted); display: grid; place-items: center; align-self: start; padding-top: 4px; }
.card .body { min-width: 0; border-left: 1px solid var(--border); padding-left: 12px; }
.card .name { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.card .branch { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--muted); margin-top: 2px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.card .meta { display: flex; gap: 6px; align-items: center; margin-top: 8px; min-height: 20px; flex-wrap: nowrap; overflow: hidden; }
.badge { font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 4px; white-space: nowrap;
  text-transform: uppercase; letter-spacing: 0.04em; }
.badge.example { background: var(--surface-2); color: var(--muted); border: 1px dashed var(--border-strong); }
.badge.manual { background: var(--surface-2); color: var(--muted); }
.badge.missing { background: var(--accent-soft); color: var(--accent); }
.badge.linked { background: transparent; color: var(--muted); padding-left: 0; text-transform: none; letter-spacing: 0; font-weight: 500; }
.pr { font-size: 12px; font-weight: 600; color: var(--accent); background: none; border: 0; padding: 0; cursor: pointer; white-space: nowrap; }
.pr:hover { text-decoration: underline; }

.overlay { position: absolute; inset: 0; pointer-events: none; }
.handle { position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%;
  border: 1.5px solid var(--accent); background: var(--surface); color: var(--accent); display: grid; place-items: center;
  pointer-events: auto; cursor: crosshair; padding: 0; }
.handle:hover { background: var(--accent); color: var(--on-accent); transform: scale(1.12); }
.handle svg { display: block; }

.float { position: absolute; display: flex; align-items: center; gap: 2px; padding: 3px; pointer-events: auto;
  background: var(--surface); border: 1px solid var(--border); border-radius: 10px; box-shadow: var(--shadow); }
.group-candidate { outline: 2px dashed var(--accent); outline-offset: 3px; }
.box-hint { position: absolute; left: 50%; transform: translateX(-50%); width: max-content; max-width: 94%;
  background: var(--surface); color: var(--text); border: 1px solid var(--border); padding: 5px 10px;
  border-radius: 6px; font-size: 12px; pointer-events: none; }
.board-tip { position: fixed; z-index: 12; width: min(222px, 90vw); background: var(--surface);
  color: var(--text); border: 1px solid var(--border-strong); border-radius: 6px; box-shadow: var(--shadow);
  padding: 7px 10px; font-size: 12px; line-height: 1.5; }
.board-tip strong { display: block; }
.toolbar { width: max-content; max-width: calc(100% - 10px); flex-wrap: wrap; justify-content: center; top: 12px; left: 50%; transform: translateX(-50%); }
.zoombar { left: 12px; bottom: 12px; }
.selbar { transform: translate(-50%, -100%); white-space: nowrap; }
.selbar[data-kind] { max-width: calc(100% - 8px); overflow-x: auto; }
.selbar[data-kind] > * { flex-shrink: 0; }
.sep { width: 1px; align-self: stretch; margin: 4px 4px; background: var(--border); }
.btn { height: 28px; min-width: 28px; padding: 0 9px; border: 0; border-radius: 7px; background: transparent; cursor: pointer;
  display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--text); white-space: nowrap; }
.btn:hover { background: var(--surface-2); }
.btn.on { background: var(--accent-soft); color: var(--accent); }
.btn.danger:hover { color: var(--accent); }
.btn[disabled] { opacity: 0.4; cursor: default; }
.btn.icon { padding: 0; width: 28px; justify-content: center; }
.zoom-value { min-width: 46px; text-align: center; font-variant-numeric: tabular-nums; color: var(--muted); font-size: 12px; }
.swatch { width: 16px; height: 16px; border-radius: 50%; border: 1px solid var(--border-strong); display: inline-block; }
.swatch[data-bg="white"] { background: #fff; } .swatch[data-bg="paper"] { background: #f6f3ec; } .swatch[data-bg="dark"] { background: #1c1b19; }
.swatch[data-color] { background: var(--note-color); border-color: color-mix(in srgb, var(--note-chip) 58%, var(--box-ink)); }
.btn.on .swatch { box-shadow: 0 0 0 2px var(--surface), 0 0 0 3.5px var(--accent); }
.selbar.with-colors { width: max-content; flex-direction: column; align-items: stretch; gap: 0; }
.common-colors, .paper-swatches, .item-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; }
.common-colors { padding: 2px 3px 5px; border-bottom: 1px solid var(--border); }
.color-info { width: 104px; padding: 0 4px; font-weight: 600; font-size: 12px; }
.color-info small { display: block; font: 10px/1.4 system-ui, sans-serif; color: var(--muted); }
.item-actions { padding-top: 3px; }
.btn.paper-choice { width: 26px; min-width: 26px; height: 28px; padding: 3px; justify-content: center; }
.paper-chip { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 4px;
  background: var(--note-color); border: 1px solid rgba(45, 35, 26, .18); }
.paper-choice[aria-pressed="true"] .paper-chip::after { content: '✓'; color: #302b28; font-weight: 700; }
.paper-choice:focus-visible { outline: 2px solid var(--accent); outline-offset: -1px; }

.notice { position: absolute; top: 56px; left: 50%; transform: translateX(-50%); max-width: 560px; pointer-events: auto;
  background: var(--surface); border: 1px solid var(--border-strong); border-left: 3px solid var(--accent);
  border-radius: 8px; padding: 8px 12px; box-shadow: var(--shadow); font-size: 12.5px; display: flex; gap: 10px; align-items: start; }
.notice button { border: 0; background: none; cursor: pointer; color: var(--muted); padding: 0 2px; }
.conflicts { position: absolute; bottom: 64px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column;
  gap: 8px; width: min(560px, calc(100% - 32px)); max-height: 60%; overflow: auto; pointer-events: auto; z-index: 6; }
.conflict { background: var(--surface); border: 1px solid var(--border-strong); border-left: 3px solid var(--accent);
  border-radius: 8px; padding: 10px 12px; box-shadow: var(--shadow); font-size: 12.5px; }
.conflict p { margin: 4px 0 8px; color: var(--muted); }
.conflict .versions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.conflict .label { display: block; font-size: 11px; color: var(--muted); margin-bottom: 2px; }
.conflict pre { margin: 0; padding: 6px 8px; max-height: 120px; overflow: auto; white-space: pre-wrap; word-break: break-word;
  font: inherit; background: var(--note-yellow); color: var(--note-text); border-radius: 6px; }
.conflict .actions { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.empty { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); text-align: center; color: var(--muted);
  pointer-events: none; font-size: 13px; line-height: 1.7; }
.empty strong { color: var(--text); font-size: 15px; display: block; margin-bottom: 4px; }

.popover { position: absolute; z-index: 5; width: 320px; max-height: 70%; overflow: auto; pointer-events: auto;
  background: var(--surface); border: 1px solid var(--border); border-radius: 10px; box-shadow: var(--shadow); padding: 10px; }
.popover h3 { margin: 2px 4px 8px; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
.popover p { margin: 4px 4px 8px; color: var(--muted); font-size: 12px; }
.popover .row { display: block; width: 100%; text-align: left; border: 0; background: none; border-radius: 7px; padding: 6px 8px; cursor: pointer; }
.popover .row:hover { background: var(--surface-2); }
.popover .row .r1 { font-weight: 600; }
.popover .row .r2 { font: 11.5px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--muted); }
.popover .row[disabled] { opacity: 0.5; cursor: default; }
.popover form { display: grid; gap: 6px; margin: 6px 4px 2px; }
.popover input { height: 28px; border: 1px solid var(--border-strong); border-radius: 6px; padding: 0 8px; background: var(--bg); color: var(--text); font: inherit; }
.popover input[aria-invalid="true"] { border-color: var(--accent); }
.popover .actions { display: flex; gap: 6px; justify-content: flex-end; }
.popover .primary { background: var(--accent); color: var(--on-accent); }
.popover .primary:hover { background: var(--accent); filter: brightness(1.08); }
.popover hr { border: 0; border-top: 1px solid var(--border); margin: 8px 0; }
.worktree-picker { max-width: calc(100% - 16px); overflow-wrap: anywhere; z-index: 7; }
.worktree-picker form { grid-template-columns: minmax(0, 1fr); }
.worktree-picker input { min-width: 0; }

.sidebar { border-left: 1px solid var(--border); background: var(--surface); display: flex; flex-direction: column; min-width: 0; }
.sidebar header { display: flex; align-items: center; gap: 8px; padding: 14px 14px 10px; font-weight: 600; font-size: 13px; }
.sidebar header .count { color: var(--muted); font-weight: 500; }
.sidebar header svg { color: var(--accent); }
.pins { list-style: none; margin: 0; padding: 0 8px; overflow: auto; flex: 1; }
.pins li { display: flex; align-items: center; gap: 4px; border-radius: 7px; }
.pins li:hover { background: var(--surface-2); }
.pins .go { flex: 1; min-width: 0; text-align: left; border: 0; background: none; padding: 7px 8px; cursor: pointer; display: flex; gap: 8px; align-items: center; }
.pins .go span.t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pins .go .swatch { width: 10px; height: 10px; flex: none; }
.pins .unpin { border: 0; background: none; color: var(--muted); cursor: pointer; width: 26px; height: 26px; border-radius: 6px; opacity: 0; }
.pins li:hover .unpin { opacity: 1; }
.pins .unpin:hover { color: var(--accent); }
.pins-empty { color: var(--muted); font-size: 12px; padding: 0 16px; line-height: 1.6; }
.sidebar footer { border-top: 1px solid var(--border); padding: 10px 14px 12px; color: var(--muted); font-size: 11.5px; line-height: 1.7; }
.sidebar footer kbd { font: 10.5px ui-monospace, Menlo, monospace; border: 1px solid var(--border-strong); border-radius: 4px; padding: 0 4px; }

/* Git history: cat-paw paths. Coats keep their colours on every background; outlines, links, text
   and the selection ring follow it. */
.gitpanel { --git-gutter: 10px; --git-control: 24px; display: none; flex-direction: column; min-width: 0; position: relative; overflow: hidden;
  border-right: 1px solid var(--border); background: var(--surface); --paw-line: #5c504a; --link: #a69d92; }
.pb[data-git="open"] .gitpanel { display: flex; }
.pb[data-bg="dark"] .gitpanel { --paw-line: #d8cec2; --link: #7f776d; }
.gitpanel header { display: flex; align-items: center; gap: 7px; padding: 4px var(--git-gutter) 2px; }
.git-tools h2 { flex: 1; margin: 0; font-size: 12px; font-weight: 600; white-space: nowrap; }
.git-tools { display: flex; align-items: center; gap: 2px; padding: 1px var(--git-gutter) 4px; position: relative; z-index: 3; }
.git-tools > div { position: relative; flex: none; }
.git-tools > h2 + div { min-width: 0; flex: 0 1 auto; max-width: 43%; margin-inline-end: 3px; }
.git-tools button.btn, .gitpanel header button.icon { min-width: 0; flex: none; display: grid; place-items: center; width: var(--git-control); height: var(--git-control); padding: 0; border-radius: 5px; }
.git-icon { display: block; width: 16px; height: 16px; fill: currentColor; pointer-events: none; }
.git-field { position: relative; display: inline-grid; min-width: 0; vertical-align: middle; }
.git-field-project { flex: 0 1 52%; }
.git-field-branches { max-width: 100%; }
.git-field select { appearance: none; box-sizing: border-box; height: var(--git-control); min-width: 0; width: 100%;
  padding: 0 32px; border: 1px solid var(--border-strong); border-radius: 5px; background: var(--surface);
  font: inherit; font-size: 12px; line-height: normal; text-align: center; text-align-last: center;
  text-overflow: ellipsis; color: var(--text); cursor: pointer; }
.git-field-branches select { field-sizing: content; width: auto; min-width: 90px; max-width: 100%; }
.git-field option { text-align: start; }
.git-field select:enabled:hover { background: var(--surface-2); }
.git-field > .git-icon { position: absolute; top: 50%; transform: translateY(-50%); }
.git-field > .git-icon:first-of-type { inset-inline-start: 10px; }
.git-field > .git-icon:last-of-type { inset-inline-end: 10px; width: 12px; height: 12px; }
.git-field:has(select:disabled) > .git-icon { opacity: .45; }
.gitpanel :is(.git-field select,.git-tools button):focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.git-tooltip { display: none; position: absolute; top: 100%; left: 0; width: 230px; padding: 9px 11px;
  color: var(--text); background: var(--surface); border: 1px solid var(--border-strong); border-radius: 7px; box-shadow: var(--shadow); }
.git-tools [data-tip] > .git-tooltip { display: grid; gap: 3px; }
.git-target { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: var(--text); }
.git-result { margin: 0 var(--git-gutter) 6px; font-size: 12px; overflow-wrap: anywhere; }
.git-target:empty, .git-result:empty { display: none; }
.git-scroll { flex: 1; overflow: auto; position: relative; }
.git-canvas { position: relative; }
.git-graph { position: absolute; left: 0; top: 0; overflow: hidden; }
.git-graph .link { fill: none; stroke: var(--link); stroke-width: 1.6; stroke-linecap: round; }
.git-graph .line { fill: none; stroke: var(--paw-line); stroke-width: 1.4; stroke-linejoin: round; }
.git-graph .dot { fill: #fffdf8; stroke: var(--paw-line); stroke-width: 1.4; }
.git-graph .arm, .git-graph .paw { cursor: pointer; }
.git-graph .dim { opacity: 0.28; }
.git-graph .ring { fill: none; stroke: var(--accent); stroke-width: 2; }
.git-graph .dot { cursor: pointer; }
.git-graph .dot.on { stroke: var(--accent); stroke-width: 2.4; }
.git-row { position: absolute; right: 10px; height: 22px; display: flex; align-items: center; gap: 6px; font-size: 12.5px;
  color: var(--text); white-space: nowrap; overflow: hidden; }
.git-row.dim { color: var(--muted); opacity: 0.6; }
.git-summary { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 5px; overflow: hidden; }
.git-author { flex: 0 40 auto; min-width: 0; color: var(--muted); overflow: hidden; text-overflow: ellipsis; }
.git-row.current .t { font-weight: 650; }
.git-row .t { min-width: 0; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: left;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.git-row .t:hover { text-decoration: underline; text-decoration-color: var(--border-strong); text-underline-offset: 3px; }
.git-row.on .t { color: var(--accent); font-weight: 600; }
.git-badges { flex: 0 1 auto; min-width: 0; max-width: 58%; display: flex; justify-content: flex-end; gap: 3px; }
.git-badge { display: inline-flex; align-items: center; min-width: 0; flex: none; gap: 3px; padding: 1px 4px;
  border: 0; border-radius: 10px; font: inherit; font-size: 11px; line-height: 16px; background: var(--surface-2); color: var(--text); }
button.git-badge { cursor: pointer; }
.git-badges .git-badge:first-child { flex: 0 1 auto; min-width: 21px; }
.git-badge .git-icon { flex: none; width: 14px; height: 14px; }
.git-badge span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.git-badge[data-kind="current"] { color: #10243b; background: #64adff; }
.git-badge[data-kind="upstream"] { color: #2d123c; background: #c497e4; }
.git-badge[data-kind="remote"] { color: #351a08; background: #ffa05e; }
.git-badge[data-kind="local"] { color: #142d49; background: #bbd8f6; }
.git-badge:focus-visible { outline: 1px solid currentColor; outline-offset: -2px; }
.git-badge:hover { box-shadow: inset 0 0 0 1px currentColor; }
.git-ref-help { position: absolute; z-index: 4; width: max-content; max-width: calc(100% - 8px);
  padding: 6px 9px; background: var(--surface); color: var(--text); border: 1px solid var(--border-strong);
  border-radius: 5px; box-shadow: var(--shadow); font-size: 12px; overflow-wrap: anywhere; }
.git-ref-help strong { display: block; }
.git-card-refs .git-badge { max-width: 100%; }
.git-card-refs .git-badge span { white-space: normal; overflow-wrap: anywhere; }
.git-status { padding: 10px 14px; color: var(--muted); font-size: 12px; line-height: 1.6; }
.git-more { margin: 4px 12px 16px; border: 1px solid var(--border); }
.git-card { flex: none; max-height: 46%; overflow: auto; margin: 0 10px 10px; padding: 10px 12px; border-radius: 10px;
  border: 1px solid var(--border-strong); background: var(--surface); box-shadow: var(--shadow); font-size: 12.5px; }
.git-card-head { display: flex; align-items: center; gap: 8px; }
.git-card-head strong { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.git-coat { width: 12px; height: 12px; border-radius: 50%; border: 1px solid var(--paw-line); flex: none; }
.git-card-label { margin-top: 6px; color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
.git-card-subject { margin-top: 2px; font-weight: 600; overflow-wrap: anywhere; }
.git-card-meta { margin-top: 2px; color: var(--muted); font: 11.5px ui-monospace, SFMono-Regular, Menlo, monospace; }
.git-card-refs { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.git-card-body { margin-top: 8px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; color: var(--text); }
.git-card-note { margin-top: 6px; color: var(--muted); font-size: 12px; }
.git-files { list-style: none; margin: 4px 0 0; padding: 0; }
.git-files li { display: flex; align-items: baseline; gap: 6px; min-width: 0; padding: 1px 0; white-space: nowrap; }
.git-file-status { flex: none; width: 14px; text-align: center; border-radius: 3px; color: var(--muted);
  font: 600 10.5px/15px ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--surface-2); }
.git-files li[data-status="A"] .git-file-status { color: #5d7f4f; }
.git-files li[data-status="D"] .git-file-status { color: var(--accent); }
.pb[data-bg="dark"] .git-files li[data-status="A"] .git-file-status { color: #a3c48f; }
.git-file-name { flex: none; max-width: 70%; overflow: hidden; text-overflow: ellipsis; }
.git-file-dir { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--muted); font-size: 11.5px; }
`
