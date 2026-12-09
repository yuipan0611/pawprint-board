import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import * as worker from './main'
import { codexConfigFiles, configDefinesPawmcp, isOnThisComputer, shellWords, withPawmcp } from './pawmcp-launch'

// The hook reads Codex's own config; point it at an empty home so the machine's own never counts.
process.env.CODEX_HOME = mkdtempSync(`${tmpdir()}/pawprint-codex-home-`)

const SCRIPT = '/Users/mia/Library/Application Support/orca/plugins/yuipan0611.pawprint-board/abc/cli/pawmcp.ts'

/** The `-c` values a command line passes, as Codex receives them. */
function overrides(command: string): string[] {
  const words = shellWords(command) ?? []
  return words.flatMap((word, i) => (word === '-c' ? [words[i + 1] ?? ''] : []))
}

test('adds the whole PawMCP server by absolute path to a lone Codex launch', () => {
  for (const command of ['codex', "codex 'fix the flaky test'", '/opt/homebrew/bin/codex --model gpt-5 -c disable_paste_burst=true']) {
    const next = withPawmcp(command, SCRIPT, 'darwin')
    assert.ok(next?.startsWith(`${command} -c `), command)
    const added = overrides(next!).filter((value) => value.startsWith('mcp_servers.pawprint.'))
    assert.deepEqual(added, ['mcp_servers.pawprint.command="node"', `mcp_servers.pawprint.args=["${SCRIPT}"]`])
    // The value after `=` is TOML; a plain string array reads the same as JSON.
    assert.deepEqual(JSON.parse(added[1]!.split('=').slice(1).join('=')), [SCRIPT])
    // Everything the launch had stays, in order, before the additions.
    assert.deepEqual(shellWords(next!)!.slice(0, shellWords(command)!.length), shellWords(command))
  }
})

test('leaves launches it cannot safely extend unchanged', () => {
  const unchanged = [
    'claude',
    'npx codex',
    "cd '/repo' && codex",
    'codex "$(cat prompt.txt)"',
    'codex -- --not-an-option',
    "codex 'unclosed",
    "codex -c mcp_servers.pawprint.command='uvx'",
    '--config=mcp_servers.pawprint.args=[] codex',
    'codex --config=mcp_servers.pawprint.enabled=false',
    "codex -c 'mcp_servers={}'",
    'codex -C /other/project',
    'codex -C/other/project',
    'codex --cd /other/project',
    'codex --cd=/other/project'
  ]
  for (const command of unchanged) assert.equal(withPawmcp(command, SCRIPT, 'darwin'), null, command)
  assert.equal(withPawmcp('codex', SCRIPT, 'win32'), null, 'Windows shells')
  assert.equal(withPawmcp('codex', 'cli/pawmcp.ts', 'darwin'), null, 'relative path')
  assert.equal(withPawmcp('codex', "/Users/o'neil/cli/pawmcp.ts", 'darwin'), null, 'quote in the path')
  assert.equal(withPawmcp('codex', '/Users/mia/a"b/cli/pawmcp.ts', 'darwin'), null, 'double quote in the path')
})

test('reads the person’s Codex config and every project folder from the root down', () => {
  assert.deepEqual(codexConfigFiles('/Users/mia/shop/', '/Users/mia/.codex'), [
    '/Users/mia/.codex/config.toml',
    '/Users/.codex/config.toml',
    '/Users/mia/.codex/config.toml',
    '/Users/mia/shop/.codex/config.toml'
  ])
})

test('splits shell words the way a POSIX shell does', () => {
  assert.deepEqual(shellWords(`codex  -c 'a b' "c \\"d\\"" e\\ f ''`), ['codex', '-c', 'a b', 'c "d"', 'e f', ''])
  assert.equal(shellWords('codex "open'), null)
})

test('treats only workspaces on this computer, outside WSL, as local', () => {
  assert.equal(isOnThisComputer({ id: 'a', path: '/Users/mia/shop', hostId: 'local' }), true)
  assert.equal(isOnThisComputer({ id: 'a', path: '/Users/mia/shop', hostId: null }), true)
  assert.equal(isOnThisComputer({ id: 'a', path: '/home/mia/shop', hostId: 'ssh:devbox' }), false)
  assert.equal(isOnThisComputer({ id: 'a', path: '\\\\wsl.localhost\\Ubuntu\\home\\mia', hostId: 'local' }), false)
  assert.equal(isOnThisComputer({ id: 'a', path: '\\\\WSL$\\Ubuntu\\home\\mia', hostId: 'local' }), false)
  assert.equal(isOnThisComputer({ id: 'a', path: '//wsl.localhost/Ubuntu/home/mia', hostId: null }), false)
  assert.equal(isOnThisComputer(undefined), false)
})

test('finds a pawprint server in Codex config files, in each way TOML can write one', () => {
  const defining = [
    '[mcp_servers.pawprint]\ncommand = "node"',
    '[ mcp_servers . "pawprint" ]\ncommand = "node"',
    "[mcp_servers.'pawprint'.env]\nA = '1'",
    'mcp_servers.pawprint.command = "node"',
    '[mcp_servers]\npawprint = { command = "node" }',
    '[mcp_servers]\npawprint.command = "node"',
    'mcp_servers = { pawprint = { command = "node" } }'
  ]
  for (const text of defining) assert.equal(configDefinesPawmcp(`model = "x"\n${text}\n[desktop]\nx = 1`), true, text)
  const other = [
    '[mcp_servers.pawprint-old]\ncommand = "node"',
    '[mcp_servers.node_repl]\nargs = ["pawprint"]',
    '# [mcp_servers.pawprint]',
    '[projects."/Users/mia/pawprint"]\ntrust_level = "trusted"',
    'notes = "mcp_servers.pawprint.command = 1"',
    ''
  ]
  for (const text of other) assert.equal(configDefinesPawmcp(text), false, text)
})

const workspaces = {
  workspaces: [
    { id: 'ws-local', kind: 'worktree', name: 'checkout', project: 'shop', projectId: 'p1', path: '/Users/mia/shop', branch: 'main', hostId: 'local' },
    { id: 'ws-ssh', kind: 'worktree', name: 'api', project: 'api', projectId: 'p2', path: '/home/mia/api', branch: 'main', hostId: 'ssh:devbox' }
  ],
  truncated: false
}

function launch(agent: string, workspaceId: string | null, command = 'codex') {
  return { agent, workspaceId, workspaceKind: workspaceId ? ('worktree' as const) : null, command, env: {} }
}

test('the launch hook gives a local Codex terminal this plugin folder’s PawMCP', async () => {
  const host = mockHost({ results: { 'workspace.list': workspaces } })
  const running = await mountWorker(worker, { host })
  const decided = (await running.hooks.fire('agent.launch.before', launch('codex', 'ws-local'))) as {
    kind: string
    event: { command: string; env: Record<string, string> }
  }
  assert.equal(decided.kind, 'continue')
  const args = overrides(decided.event.command).find((value) => value.startsWith('mcp_servers.pawprint.args='))
  const [script] = JSON.parse(args!.slice('mcp_servers.pawprint.args='.length)) as string[]
  assert.ok(script!.startsWith('/') && script!.endsWith('/cli/pawmcp.ts'), script)
  assert.ok(!script!.includes('/worker/'), 'the plugin root, not the worker folder')
  assert.deepEqual(decided.event.env, {})
  assert.equal(running.refusals.length, 0)
})

test('the launch hook leaves other agents, remote and unknown workspaces alone', async () => {
  const host = mockHost({ results: { 'workspace.list': workspaces } })
  const running = await mountWorker(worker, { host })
  for (const event of [launch('claude', 'ws-local', 'claude'), launch('codex', null), launch('codex', 'ws-ssh'), launch('codex', 'ws-gone')]) {
    const decided = (await running.hooks.fire('agent.launch.before', event)) as { kind: string; event: { command: string } }
    assert.equal(decided.kind, 'continue')
    assert.equal(decided.event.command, event.command, `${event.agent} ${event.workspaceId}`)
  }
  // Only the two Codex launches with a workspace needed the list.
  assert.equal(host.callsOf('workspace.list').length, 2)
})

test('the launch hook leaves Codex alone when its own config already has a pawprint server', async () => {
  const project = mkdtempSync(`${tmpdir()}/pawprint-project-`)
  const list = { workspaces: [{ ...workspaces.workspaces[0]!, path: project }], truncated: false }
  const running = await mountWorker(worker, { host: mockHost({ results: { 'workspace.list': list } }) })
  const fire = async () =>
    ((await running.hooks.fire('agent.launch.before', launch('codex', 'ws-local'))) as { event: { command: string } }).event.command
  assert.notEqual(await fire(), 'codex', 'nothing configured yet: PawMCP is added')

  mkdirSync(`${project}/.codex`)
  writeFileSync(`${project}/.codex/config.toml`, '[mcp_servers.pawprint]\ncommand = "node"\n')
  assert.equal(await fire(), 'codex', "the workspace's own Codex config")

  // A project folder above the workspace, as Codex reads layers from the project root down.
  const nested = `${project}/apps/web`
  mkdirSync(nested, { recursive: true })
  const nestedList = { workspaces: [{ ...workspaces.workspaces[0]!, path: nested }], truncated: false }
  const nestedRun = await mountWorker(worker, { host: mockHost({ results: { 'workspace.list': nestedList } }) })
  const nestedDecision = (await nestedRun.hooks.fire('agent.launch.before', launch('codex', 'ws-local'))) as { event: { command: string } }
  assert.equal(nestedDecision.event.command, 'codex', "a parent folder's Codex config")

  const home = process.env.CODEX_HOME
  process.env.CODEX_HOME = mkdtempSync(`${tmpdir()}/pawprint-codex-home-`)
  writeFileSync(`${process.env.CODEX_HOME}/config.toml`, '[mcp_servers.pawprint]\nargs = ["--allow", "/x"]\n')
  writeFileSync(`${project}/.codex/config.toml`, '')
  try {
    assert.equal(await fire(), 'codex', "the person's own Codex config")
  } finally {
    process.env.CODEX_HOME = home
  }
})
