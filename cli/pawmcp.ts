#!/usr/bin/env node
// PawMCP — a local stdio MCP server exposing the memo operations of
// docs/specs/pawprint-memo-operations.md. It shares the CLI's write layer (cli/board-file.ts).
//
// Which boards it may touch is fixed when it starts, by the person who configures it:
//   pawmcp --allow /path/a.worktree-board.json --allow /path/b.worktree-board.json
//   pawmcp --config ~/.config/pawprint/pawmcp.json      ({ "boards": ["/path/a.worktree-board.json"] })
// With neither, the file named by PAWMCP_CONFIG (empty disables it), else ~/.config/pawprint/pawmcp.json.
// Boards given on the command line are the whole list: those files are not added to them.
// Tool calls name a board by path; nothing in a tool call can add a board to that list.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import { OpError } from './board-file.ts'
import type { OpInput, OpName } from './memo-ops.ts'
import { failure, runOp, type Reply } from './run.ts'

const SERVER = { name: 'pawmcp', title: 'Pawprint Board memos', version: '0.1.0' }
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const DEFAULT_CONFIG = resolve(homedir(), '.config/pawprint/pawmcp.json')

// ---- allow list ---------------------------------------------------------------------------------

function loadAllowList(argv: string[]): string[] {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    options: { allow: { type: 'string', multiple: true }, config: { type: 'string' } }
  })
  const fromCommandLine = values.allow !== undefined || values.config !== undefined
  const configPath = fromCommandLine
    ? values.config
    : process.env.PAWMCP_CONFIG ?? (existsSync(DEFAULT_CONFIG) ? DEFAULT_CONFIG : undefined)
  const boards: string[] = [...(values.allow ?? [])].map((path) => resolve(path))
  if (configPath) {
    const config = JSON.parse(readFileSync(configPath, 'utf8')) as { boards?: unknown }
    if (!Array.isArray(config.boards) || !config.boards.every((path) => typeof path === 'string')) {
      throw new Error(`${configPath}: "boards" must be a list of board file paths`)
    }
    for (const path of config.boards as string[]) boards.push(isAbsolute(path) ? path : resolve(dirname(configPath), path))
  }
  return [...new Set(boards)]
}

/** The real path of a file, or of its folder plus its name when the file does not exist yet. */
function realTarget(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    try {
      return resolve(realpathSync(dirname(path)), path.slice(dirname(path).length + 1))
    } catch {
      return resolve(path)
    }
  }
}

function checkAllowed(allowed: string[], requested: unknown): string {
  if (typeof requested !== 'string' || !requested) throw new OpError('usage', 'board is required: pass one of the paths from boards_list.')
  const target = realTarget(resolve(requested))
  if (!allowed.some((path) => realTarget(path) === target)) {
    throw new OpError('not_allowed', 'This board is not in the PawMCP allow list. Ask the person who set up PawMCP to add it.')
  }
  return requested
}

// ---- tools --------------------------------------------------------------------------------------

const board = { type: 'string', description: 'Absolute path of a .worktree-board.json file from boards_list' }
const id = { type: 'string', description: 'Memo id, e.g. note-1 or note-k3f9q2xa7m' }
const text = { type: 'string', description: 'Memo text' }

const TOOLS: { name: string; op?: OpName; description: string; inputSchema: Record<string, unknown>; readOnly: boolean }[] = [
  {
    name: 'boards_list',
    description: 'List the Pawprint Board files this server may read and write.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    readOnly: true
  },
  {
    name: 'memo_search',
    op: 'search',
    description: 'Find memos (sticky notes) whose text contains the query; an empty query lists all. Returns each memo with its textVersion.',
    inputSchema: { type: 'object', properties: { board, query: { type: 'string' } }, required: ['board'], additionalProperties: false },
    readOnly: true
  },
  {
    name: 'memo_add',
    op: 'add',
    description: 'Add a memo. Without x/y it is placed to the right of everything on the board.',
    inputSchema: {
      type: 'object',
      properties: {
        board,
        text,
        color: { type: 'string', enum: ['yellow', 'green', 'blue', 'pink', 'violet'] },
        pin: { type: 'boolean', description: 'Also pin it to the top of the pinned list' },
        x: { type: 'number' },
        y: { type: 'number' }
      },
      required: ['board', 'text'],
      additionalProperties: false
    },
    readOnly: false
  },
  {
    name: 'memo_append',
    op: 'append',
    description: 'Append a line to the end of a memo, e.g. a test result for a handoff note. Not idempotent: do not retry a call that succeeded.',
    inputSchema: { type: 'object', properties: { board, id, text }, required: ['board', 'id', 'text'], additionalProperties: false },
    readOnly: false
  },
  {
    name: 'memo_set_text',
    op: 'set-text',
    description: 'Replace a memo text. Pass the textVersion you read; if the memo changed since, nothing is written and the current memo is returned as a conflict.',
    inputSchema: {
      type: 'object',
      properties: { board, id, text, expectVersion: { type: 'string', description: 'textVersion from memo_search' } },
      required: ['board', 'id', 'text', 'expectVersion'],
      additionalProperties: false
    },
    readOnly: false
  },
  {
    name: 'memo_pin',
    op: 'pin',
    description: 'Pin or unpin a memo. Sending the same state again changes nothing.',
    inputSchema: { type: 'object', properties: { board, id, pinned: { type: 'boolean' } }, required: ['board', 'id', 'pinned'], additionalProperties: false },
    readOnly: false
  }
]

function callTool(allowed: string[], name: string, args: Record<string, unknown>): Reply | { ok: true; op: 'boards_list'; result: { boards: string[] } } {
  if (name === 'boards_list') return { ok: true, op: 'boards_list', result: { boards: allowed } }
  const tool = TOOLS.find((candidate) => candidate.name === name)
  if (!tool?.op) throw Object.assign(new Error(`Unknown tool ${name}`), { rpcCode: -32602 })
  try {
    const path = checkAllowed(allowed, args.board)
    return runOp(tool.op, path, args as OpInput)
  } catch (error) {
    return failure(tool.op, error, typeof args.board === 'string' ? resolve(args.board) : undefined)
  }
}

// ---- JSON-RPC over stdio ------------------------------------------------------------------------

type Message = { jsonrpc: '2.0'; id?: string | number | null; method?: string; params?: Record<string, unknown> }

function send(message: Record<string, unknown>) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
}

function handle(allowed: string[], message: Message) {
  const { id: requestId, method, params = {} } = message
  if (requestId === undefined || requestId === null) return // a notification, e.g. notifications/initialized
  try {
    switch (method) {
      case 'initialize': {
        const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : ''
        const protocolVersion = PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[1]
        send({
          id: requestId,
          result: {
            protocolVersion,
            capabilities: { tools: { listChanged: false } },
            serverInfo: SERVER,
            instructions:
              'Edit memos (sticky notes) on Pawprint Board files. Read with memo_search before memo_set_text. Only boards listed by boards_list are writable.'
          }
        })
        return
      }
      case 'ping':
        send({ id: requestId, result: {} })
        return
      case 'tools/list':
        send({
          id: requestId,
          result: {
            tools: TOOLS.map(({ name, description, inputSchema, readOnly }) => ({
              name,
              description,
              inputSchema,
              annotations: { readOnlyHint: readOnly, destructiveHint: false, idempotentHint: readOnly, openWorldHint: false }
            }))
          }
        })
        return
      case 'tools/call': {
        const name = typeof params.name === 'string' ? params.name : ''
        const args = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Record<string, unknown>
        const reply = callTool(allowed, name, args)
        send({
          id: requestId,
          result: { content: [{ type: 'text', text: JSON.stringify(reply) }], structuredContent: reply, isError: !reply.ok }
        })
        return
      }
      default:
        send({ id: requestId, error: { code: -32601, message: `Method not found: ${method}` } })
    }
  } catch (error) {
    const rpcCode = (error as { rpcCode?: number }).rpcCode ?? -32603
    send({ id: requestId, error: { code: rpcCode, message: (error as Error).message } })
  }
}

function main() {
  let allowed: string[]
  try {
    allowed = loadAllowList(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`pawmcp: ${(error as Error).message}\n`)
    process.exitCode = 2
    return
  }
  if (!allowed.length) process.stderr.write('pawmcp: no boards allowed; pass --allow <board> or --config <file>\n')
  const lines = createInterface({ input: process.stdin })
  lines.on('line', (line) => {
    if (!line.trim()) return
    let message: Message
    try {
      message = JSON.parse(line) as Message
    } catch {
      send({ id: null, error: { code: -32700, message: 'Parse error' } })
      return
    }
    handle(allowed, message)
  })
}

main()
