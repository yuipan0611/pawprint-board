// D07: PawMCP as a real stdio process, next to the CLI, on copies of the example board.
// Run: node --test test/pawmcp.test.ts   (Node 22.18+)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const SERVER = new URL('../cli/pawmcp.ts', import.meta.url).pathname
const CLI = new URL('../cli/pawprint.ts', import.meta.url).pathname
const FIXTURE = new URL('../fixtures/example.worktree-board.json', import.meta.url).pathname
const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
// Every server here gets an empty home, so an allow list on the machine running the tests
// (~/.config/pawprint/pawmcp.json, PAWMCP_CONFIG) never reaches them.
const EMPTY_HOME = mkdtempSync(join(tmpdir(), 'pawmcp-home-'))
const ISOLATED = { ...process.env, HOME: EMPTY_HOME, USERPROFILE: EMPTY_HOME, PAWMCP_CONFIG: undefined }

function boards() {
  const dir = mkdtempSync(join(tmpdir(), 'pawmcp-'))
  const allowed = join(dir, 'allowed.worktree-board.json')
  const other = join(dir, 'other.worktree-board.json')
  copyFileSync(FIXTURE, allowed)
  copyFileSync(FIXTURE, other)
  const link = join(dir, 'sneaky.worktree-board.json')
  symlinkSync(other, link)
  return { dir, allowed, other, link }
}

class Client {
  child: ChildProcessWithoutNullStreams
  next = 1
  waiting = new Map<number, (message: any) => void>()
  constructor(args: string[], env: Record<string, string | undefined> = ISOLATED) {
    this.child = spawn(process.execPath, [SERVER, ...args], { env })
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      const message = JSON.parse(line)
      this.waiting.get(message.id)?.(message)
    })
  }
  request(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = this.next++
    return new Promise((resolve) => {
      this.waiting.set(id, resolve)
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })
  }
  notify(method: string) {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`)
  }
  async call(name: string, args: Record<string, unknown>) {
    const response = await this.request('tools/call', { name, arguments: args })
    return response.result
  }
  close() {
    this.child.stdin.end()
    this.child.kill()
  }
}

async function started(args: string[], env?: Record<string, string | undefined>) {
  const client = new Client(args, env)
  const init = await client.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '0' }
  })
  client.notify('notifications/initialized')
  return { client, init }
}

function cli(args: string[]): Promise<any> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args, '--json'])
    let out = ''
    child.stdout.on('data', (chunk) => (out += chunk))
    child.on('close', () => resolve(JSON.parse(out)))
  })
}

test('initialize, tools/list and tools/call over real stdio', async () => {
  const b = boards()
  const { client, init } = await started(['--allow', b.allowed])
  try {
    assert.equal(init.result.protocolVersion, '2025-06-18')
    assert.ok(init.result.capabilities.tools)
    const list = await client.request('tools/list')
    const names = list.result.tools.map((tool: { name: string }) => tool.name)
    assert.deepEqual(names.sort(), ['boards_list', 'memo_add', 'memo_append', 'memo_pin', 'memo_search', 'memo_set_text'])
    const listed = await client.call('boards_list', {})
    assert.deepEqual(listed.structuredContent.result.boards, [b.allowed])
    const appended = await client.call('memo_append', { board: b.allowed, id: 'note-1', text: 'API tests passed' })
    assert.equal(appended.isError, false)
    assert.deepEqual(JSON.parse(appended.content[0].text), appended.structuredContent)
    const unknown = await client.request('tools/call', { name: 'nope', arguments: {} })
    assert.equal(unknown.error.code, -32602)
  } finally {
    client.close()
  }
})

test('the same operation through the CLI and PawMCP gives the same result, and ids made by each are found by the other', async () => {
  const b = boards()
  const { client } = await started(['--allow', b.allowed])
  try {
    const viaMcp = (await client.call('memo_search', { board: b.allowed, query: '' })).structuredContent
    const viaCli = await cli(['search', '--board', b.allowed, '--query', ''])
    assert.deepEqual(viaMcp, viaCli)
    const madeByCli = (await cli(['add', '--board', b.allowed, '--text', 'from the CLI'])).result.memo.id
    const madeByMcp = (await client.call('memo_add', { board: b.allowed, text: 'from PawMCP' })).structuredContent.result.memo.id
    assert.notEqual(madeByCli, madeByMcp)
    const seenByMcp = (await client.call('memo_search', { board: b.allowed, query: 'from the CLI' })).structuredContent.result.memos
    const seenByCli = (await cli(['search', '--board', b.allowed, '--query', 'from PawMCP'])).result.memos
    assert.deepEqual(seenByMcp.map((memo: { id: string }) => memo.id), [madeByCli])
    assert.deepEqual(seenByCli.map((memo: { id: string }) => memo.id), [madeByMcp])
  } finally {
    client.close()
  }
})

test('appends from the CLI and PawMCP at the same time both land', async () => {
  const b = boards()
  const { client } = await started(['--allow', b.allowed])
  try {
    await Promise.all([
      client.call('memo_append', { board: b.allowed, id: 'note-1', text: 'via mcp' }),
      cli(['append', '--board', b.allowed, '--id', 'note-1', '--text', 'via cli']),
      client.call('memo_append', { board: b.allowed, id: 'note-1', text: 'via mcp 2' }),
      cli(['append', '--board', b.allowed, '--id', 'note-1', '--text', 'via cli 2'])
    ])
    const text: string = JSON.parse(readFileSync(b.allowed, 'utf8')).items.find((item: { id: string }) => item.id === 'note-1').text
    for (const line of ['via mcp', 'via cli', 'via mcp 2', 'via cli 2']) {
      assert.equal(text.split('\n').filter((candidate) => candidate === line).length, 1, line)
    }
  } finally {
    client.close()
  }
})

test('another board in the same folder and a symlink to it are refused; their files stay the same', async () => {
  const b = boards()
  const { client } = await started(['--allow', b.allowed])
  try {
    const before = hash(b.other)
    for (const target of [b.other, b.link, join(b.dir, '..', b.dir.split('/').pop() as string, 'other.worktree-board.json')]) {
      const result = await client.call('memo_append', { board: target, id: 'note-1', text: 'should not land' })
      assert.equal(result.isError, true)
      assert.equal(result.structuredContent.error.code, 'not_allowed')
    }
    const smuggled = await client.call('memo_append', { board: b.other, id: 'note-1', text: 'x', allow: [b.other] })
    assert.equal(smuggled.structuredContent.error.code, 'not_allowed', 'tool input cannot widen the list')
    assert.equal(hash(b.other), before)
  } finally {
    client.close()
  }
})

test('a config file can hold the allow list', async () => {
  const b = boards()
  const config = join(b.dir, 'pawmcp.json')
  writeFileSync(config, JSON.stringify({ boards: ['allowed.worktree-board.json'] }))
  const { client } = await started(['--config', config])
  try {
    const ok = await client.call('memo_pin', { board: b.allowed, id: 'note-1', pinned: true })
    assert.equal(ok.isError, false)
    assert.equal(ok.structuredContent.changed, false)
    const refused = await client.call('memo_pin', { board: b.other, id: 'note-1', pinned: false })
    assert.equal(refused.structuredContent.error.code, 'not_allowed')
  } finally {
    client.close()
  }
})

test('boards given when it starts are the whole list; the default files count only without them', async () => {
  const b = boards()
  const home = mkdtempSync(join(tmpdir(), 'pawmcp-home-'))
  mkdirSync(join(home, '.config/pawprint'), { recursive: true })
  writeFileSync(join(home, '.config/pawprint/pawmcp.json'), JSON.stringify({ boards: [b.other] }))
  const envConfig = join(b.dir, 'from-env.json')
  writeFileSync(envConfig, JSON.stringify({ boards: [b.link] }))
  const withHome = { ...ISOLATED, HOME: home, USERPROFILE: home }
  const listed = async (args: string[], env: Record<string, string | undefined>) => {
    const { client } = await started(args, env)
    try {
      return (await client.call('boards_list', {})).structuredContent.result.boards
    } finally {
      client.close()
    }
  }
  assert.deepEqual(await listed(['--allow', b.allowed], withHome), [b.allowed])
  assert.deepEqual(await listed(['--allow', b.allowed], { ...withHome, PAWMCP_CONFIG: envConfig }), [b.allowed])
  assert.deepEqual(await listed(['--config', envConfig], withHome), [b.link])
  assert.deepEqual(await listed([], withHome), [b.other])
  assert.deepEqual(await listed([], { ...withHome, PAWMCP_CONFIG: '' }), [])
  assert.deepEqual(await listed([], { ...withHome, PAWMCP_CONFIG: envConfig }), [b.link])
  const { client } = await started(['--allow', b.allowed], withHome)
  try {
    const before = hash(b.other)
    const refused = await client.call('memo_append', { board: b.other, id: 'note-1', text: 'from the default file' })
    assert.equal(refused.structuredContent.error.code, 'not_allowed')
    assert.equal(hash(b.other), before)
  } finally {
    client.close()
  }
})
