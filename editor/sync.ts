import { mergeBoardsDetailed, parseBoard, serializeBoard, type Board, type TextConflict } from './model'

/** The only code that talks to Orca's document: sends edits, keeps unsaved changes, and merges
 *  an outside write (an agent, a Git pull) field by field. When the same memo text changed on both
 *  sides, the file keeps the outside text and `onConflict` receives both versions so the editor
 *  can show them and let the person restore their draft. */
export function start(onConflict?: (conflicts: TextConflict[]) => void) {
  const document = orca.document
  if (!document) {
    throw new Error('this file runs as a custom editor')
  }
  return document.session<Board>({
    decode: (content) => parseBoard(content.kind === 'text' ? content.text : ''),
    encode: (board) => ({ kind: 'text', text: serializeBoard(board) }),
    merge: (base, outside, mine) => {
      const { board, conflicts } = mergeBoardsDetailed(base, outside, mine)
      if (conflicts.length) onConflict?.(conflicts)
      return board
    }
  })
}
