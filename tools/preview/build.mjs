// Transpiles the plugin's editor/*.ts into <out>/editor/*.js and copies the stand-in host page.
// Usage: node build.mjs <repo> <out> <path to an existing typescript package>
import { copyFileSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const [repo, out, tsPath] = process.argv.slice(2)
const ts = createRequire(import.meta.url)(tsPath)
mkdirSync(`${out}/editor`, { recursive: true })
for (const file of readdirSync(`${repo}/editor`)) {
  if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue
  const src = readFileSync(`${repo}/editor/${file}`, 'utf8')
  let js = ts.transpileModule(src, { compilerOptions: { target: 99, module: 99 } }).outputText
  js = js.replace(/from '(\.\/[^']+)'/g, "from '$1.js'").replace(/import '(\.\/[^']+)'/g, "import '$1.js'")
  writeFileSync(`${out}/editor/${file.replace(/\.ts$/, '.js')}`, js)
}
copyFileSync(new URL('./index.html', import.meta.url), `${out}/index.html`)
console.log('built')
