// The few Node APIs the worker and its tests use. A trusted worker runs in a Node.js process, but
// the plugin's type setup has no Node typings.
declare module 'node:crypto' {
  type Hash = { update(value: string): Hash; digest(encoding: 'hex'): string }
  export function createHash(algorithm: 'sha256'): Hash
}

declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: readonly string[],
    options: {
      cwd?: string
      signal?: AbortSignal
      timeout?: number
      maxBuffer?: number
      windowsHide?: boolean
      env?: Record<string, string | undefined>
    },
    callback: (error: Error | null, stdout: string, stderr: string) => void
  ): unknown
  export function execFileSync(file: string, args: readonly string[], options?: { cwd?: string; env?: Record<string, string | undefined> }): unknown
}
declare module 'node:fs' {
  export function mkdtempSync(prefix: string): string
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void
  export function writeFileSync(path: string, data: string): void
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void
}
declare module 'node:os' {
  export function tmpdir(): string
  export function homedir(): string
}
declare module 'node:fs/promises' {
  export function readFile(path: string | URL, encoding: 'utf8'): Promise<string>
}
declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string
}
declare const process: { env: Record<string, string | undefined>; platform: string }
