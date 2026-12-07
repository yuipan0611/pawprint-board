import { mountBoard } from './app'
import { parseBoardWithWarning } from './model'
import { start } from './sync'

const root = document.getElementById('root') ?? document.body
const doc = await start()
const first = await orca.document?.get()
const warning = first?.content.kind === 'text' ? parseBoardWithWarning(first.content.text).warning : undefined
mountBoard(root, doc, warning ?? (doc.readOnly ? 'This board is read-only here.' : undefined))
