import { mergeBoards, parseBoard, serializeBoard, type Board } from './model'

/** The only code that talks to Orca's document: sends edits, keeps unsaved changes, and merges
 *  an outside write (an agent, a Git pull) by item and edge id. */
export function start() {
  const document = orca.document
  if (!document) {
    throw new Error('this file runs as a custom editor')
  }
  return document.session<Board>({
    decode: (content) => parseBoard(content.kind === 'text' ? content.text : ''),
    encode: (board) => ({ kind: 'text', text: serializeBoard(board) }),
    merge: mergeBoards
  })
}
