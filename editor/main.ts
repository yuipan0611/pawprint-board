import { mountBoard } from './app'
import { parseBoardWithWarning, type TextConflict } from './model'
import { start } from './sync'

const root = document.getElementById('root') ?? document.body
const conflictListeners = new Set<(conflicts: TextConflict[]) => void>()
const doc = await start((conflicts) => conflictListeners.forEach((listener) => listener(conflicts)))
const first = await orca.document?.get()
const warning = first?.content.kind === 'text' ? parseBoardWithWarning(first.content.text).warning : undefined
mountBoard(root, doc, warning ?? (doc.readOnly ? 'This board is read-only here.' : undefined), (listener) => {
  conflictListeners.add(listener)
})
