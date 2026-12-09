#!/usr/bin/env node
// pawprint — edit memos on a Pawprint Board file without opening Orca.
// Contract: docs/specs/pawprint-memo-operations.md. Needs Node 22.18+ (runs TypeScript directly).
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { OpError } from './board-file.ts'
import { OPS, type OpInput, type OpName } from './memo-ops.ts'
import { exitCode, failure, runOp, type Reply } from './run.ts'

const HELP = `Usage: pawprint <command> --board <file.worktree-board.json> [options] [--json]

Commands
  search   --query <text>                     Find memos (empty query lists all)
  add      --text <text> [--color c] [--pin] [--x n --y n]
  append   --id <memo id> --text <text>       Add a line to the end of a memo
  set-text --id <memo id> --text <text> --expect-version <textVersion>
  pin      --id <memo id> (--on | --off)

  --text-file <path|->  reads the text from a file or stdin instead of --text
  --json                prints one JSON object (see docs/specs/pawprint-memo-operations.md)

Use only while the board is not open in Orca.`

function main(argv: string[]): number {
  const [command, ...rest] = argv
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    process.stdout.write(`${HELP}\n`)
    return command ? 0 : 2
  }
  let values: Record<string, string | boolean | undefined>
  try {
    values = parseArgs({
      args: rest,
      strict: true,
      options: {
        board: { type: 'string' },
        query: { type: 'string' },
        id: { type: 'string' },
        text: { type: 'string' },
        'text-file': { type: 'string' },
        color: { type: 'string' },
        pin: { type: 'boolean' },
        on: { type: 'boolean' },
        off: { type: 'boolean' },
        x: { type: 'string' },
        y: { type: 'string' },
        'expect-version': { type: 'string' },
        json: { type: 'boolean' }
      }
    }).values
  } catch (error) {
    return print(failure(command, usage((error as Error).message)), argv.includes('--json'))
  }
  const json = values.json === true
  if (!(OPS as readonly string[]).includes(command)) return print(failure(command, usage(`Unknown command ${command}.`)), json)
  if (typeof values.board !== 'string' || !values.board) return print(failure(command, usage('--board is required.')), json)
  if (values.on && values.off) return print(failure(command, usage('Use --on or --off, not both.')), json)

  let text = values.text as string | undefined
  if (typeof values['text-file'] === 'string') {
    try {
      text = readFileSync(values['text-file'] === '-' ? 0 : values['text-file'], 'utf8').replace(/\r?\n$/, '')
    } catch (error) {
      return print(failure(command, usage(`Cannot read --text-file: ${(error as Error).message}`)), json)
    }
  }
  const input: OpInput = {
    query: values.query ?? '',
    id: values.id,
    text,
    color: values.color,
    pin: values.pin === true,
    pinned: values.on ? true : values.off ? false : undefined,
    x: values.x,
    y: values.y,
    expectVersion: values['expect-version']
  }
  return print(runOp(command as OpName, values.board, input), json)
}

function usage(message: string) {
  return new OpError('usage', message)
}

function print(reply: Reply, json: boolean): number {
  if (json) {
    process.stdout.write(`${JSON.stringify(reply)}\n`)
  } else if (reply.ok) {
    const result = reply.result as { memos?: { id: string; text: string }[]; memo?: { id: string; text: string; pinned: boolean } }
    if (result.memos) {
      for (const memo of result.memos) process.stdout.write(`${memo.id}\t${memo.text.replace(/\n/g, ' ⏎ ')}\n`)
      if (!result.memos.length) process.stdout.write('No memos found.\n')
    } else if (result.memo) {
      const what = reply.changed ? 'Updated' : 'No change to'
      process.stdout.write(`${what} ${result.memo.id}${result.memo.pinned ? ' (pinned)' : ''}\n`)
    }
  } else {
    process.stderr.write(`pawprint ${reply.op}: ${reply.error.message}\n`)
  }
  return exitCode(reply)
}

process.exitCode = main(process.argv.slice(2))
