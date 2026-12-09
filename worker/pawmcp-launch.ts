// Gives the Codex terminals Orca starts on this computer the plugin's PawMCP server by its absolute
// path. Why: Orca hands `contributes.mcpServers` to agents as `node cli/pawmcp.ts` with no working
// directory, so Codex looks for the file in the workspace and starts nothing (D09 record). Orca
// adds its own `-c mcp_servers.*` after this hook and leaves out a server the command line already
// names, so the whole server goes here, never only a `cwd`. A `pawprint` server in Codex's own
// config wins: `-c` would overwrite its command and arguments, so the launch is left alone then.

export const PAWMCP_SERVER = 'pawprint'

// Like Orca's own `-c` additions: only a lone Codex invocation is safe. A wrapper may not pass the
// flags on, a compound line would hand them to another command, and `--` ends Codex's options.
const SHELL_SYNTAX = /[;&|<>`$()\n\r]/
// The path goes into a TOML basic string inside single shell quotes; anything that would need
// escaping in either is left alone rather than escaped.
const UNSAFE_PATH = /['"\\\u0000-\u001f\u007f]/

/** The words of a shell command line, or null when its quotes don't close. */
export function shellWords(command: string): string[] | null {
  const words: string[] = []
  let word = ''
  let started = false
  let quote: "'" | '"' | null = null
  for (let i = 0; i < command.length; i++) {
    const char = command[i]!
    if (quote === "'") {
      if (char === "'") quote = null
      else word += char
    } else if (quote === '"') {
      if (char === '"') quote = null
      else if (char === '\\' && i + 1 < command.length && '"\\$`'.includes(command[i + 1]!)) word += command[++i]
      else word += char
    } else if (char === "'" || char === '"') {
      quote = char
      started = true
    } else if (char === '\\' && i + 1 < command.length) {
      word += command[++i]
      started = true
    } else if (char === ' ' || char === '\t') {
      if (started) words.push(word)
      word = ''
      started = false
    } else {
      word += char
      started = true
    }
  }
  if (quote) return null
  if (started) words.push(word)
  return words
}

function isCodex(word: string | undefined): boolean {
  return /^codex$/i.test(word?.split('/').pop() ?? '')
}

/** Whether a `-c` value sets this server, or replaces every server at once. */
function namesPawmcp(value: string): boolean {
  const key = value.slice(0, Math.max(0, value.indexOf('='))).trim()
  return key === 'mcp_servers' || key.startsWith(`mcp_servers.${PAWMCP_SERVER}.`) ||
    key === `mcp_servers.${PAWMCP_SERVER}` || /^mcp_servers\.["']pawprint["']/.test(key)
}

/**
 * `command` with PawMCP added as `-c mcp_servers.pawprint.*`, or null to leave the launch as it is:
 * not a lone Codex command, a Windows launch, a path that would need escaping, a launch in another
 * directory (`-C`, `--cd`), or a command line that already sets the server (the person's own
 * setting wins).
 */
export function withPawmcp(command: string, script: string, platform: string): string | null {
  if (platform === 'win32' || SHELL_SYNTAX.test(command) || UNSAFE_PATH.test(script) || !script.startsWith('/')) return null
  const words = shellWords(command)
  if (!words || !isCodex(words[0]) || words.includes('--')) return null
  // Another working directory brings its own project config, which this hook does not read.
  if (words.some((word) => word.startsWith('-C') || word === '--cd' || word.startsWith('--cd='))) return null
  for (let i = 1; i < words.length; i++) {
    const word = words[i]!
    const value = word === '-c' || word === '--config' ? words[i + 1] ?? '' : word.startsWith('--config=') ? word.slice(9) : null
    if (value !== null && namesPawmcp(value)) return null
  }
  const key = `mcp_servers.${PAWMCP_SERVER}`
  return `${command} -c '${key}.command="node"' -c '${key}.args=["${script}"]'`
}

type ListedWorkspace = { id: string; path: string; hostId: string | null }

/** Whether the workspace runs on this computer, so a desktop path means something to its agent. */
export function isOnThisComputer(workspace: ListedWorkspace | undefined): boolean {
  if (!workspace || (workspace.hostId !== 'local' && workspace.hostId !== null)) return false
  return !/^(?:\\\\wsl\.localhost\\|\\\\wsl\$\\|\/\/wsl\.localhost\/)/i.test(workspace.path)
}

/** A dotted TOML key with its quotes and spaces taken off each part. */
function bareKey(key: string): string {
  return key.split('.').map((part) => part.trim().replace(/^(["'])(.*)\1$/, '$2')).join('.')
}

/**
 * Whether a Codex `config.toml` defines the `pawprint` server: a `[mcp_servers.pawprint]` table,
 * a dotted `mcp_servers.pawprint.*` key, or `pawprint` inside an `mcp_servers` table or inline
 * table. A line-by-line reading, not a TOML parser.
 */
export function configDefinesPawmcp(text: string): boolean {
  const server = `mcp_servers.${PAWMCP_SERVER}`
  const names = (key: string) => key === server || key.startsWith(`${server}.`)
  let table = ''
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const header = /^\[\[?([^\]]+)\]\]?/.exec(line)
    if (header) {
      table = bareKey(header[1]!)
      if (names(table)) return true
      continue
    }
    const equals = line.indexOf('=')
    if (equals <= 0) continue
    const key = bareKey(line.slice(0, equals))
    const full = table ? `${table}.${key}` : key
    if (names(full)) return true
    if (full === 'mcp_servers' && /(?:^|[{,\s])["']?pawprint["']?\s*[=.]/.test(line.slice(equals + 1))) return true
  }
  return false
}

/** The Codex config files that can apply to a launch in `workspacePath`: the person's, then each
 *  folder's `.codex/config.toml` from the top folder down. Codex reads project layers from the
 *  project root down to the working directory; every folder above is read, which errs on the side
 *  of finding a server the person set up. */
export function codexConfigFiles(workspacePath: string, codexHome: string): string[] {
  const parts = workspacePath.split('/').filter(Boolean)
  const folders = parts.map((_, i) => `/${parts.slice(0, i + 1).join('/')}`)
  return [`${codexHome}/config.toml`, ...folders.map((folder) => `${folder}/.codex/config.toml`)]
}
