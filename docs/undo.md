# Undo

[README](../README.md) · **English** · [한국어](ko/undo.md)

- [Which undo to use](#which-undo-to-use)
- [Undo a deletion](#undo-a-deletion)
- [Undo a move](#undo-a-move)
- [When there is no Undo button](#when-there-is-no-undo-button)
- [Rows, order and limits](#rows-order-and-limits)

## Which undo to use

| What you did | How to undo it |
| --- | --- |
| Deleted an entry, or moved it to another day | **Undo** in the list under the calendar, or the command **Undo the last deletion or move** |
| Any other change, in a note open for editing | Ctrl+Z (Cmd+Z on macOS) in that note |
| Any other change, in a note that is closed or open only in reading view | Change it back yourself. The file is changed directly, and Ctrl+Z does not reach it |

Moving to another day includes a drag, **Move to date…**, the arrow in **Overdue**, and a new first day.

<img src="images/undo.png" width="340" alt="The Undo row in the list after a move">

After a reload of Obsidian or of the plugin, the rows are gone. What is left then is Ctrl+Z in a note that is still open, or Obsidian's File recovery.

## Undo a deletion

The row says `Deleted "title" (Mon, Dec 21)`; under that very day it leaves out the day. It stays until you undo or dismiss it.

**Undo** works only while the note is exactly as the delete left it, character for character. It puts the lines back where they were and checks that the result is exactly the earlier note. It never searches for a place or guesses, so lines cannot come back in the wrong place or twice.

**Copy lines** (an icon) puts the deleted lines on the clipboard. On a phone or tablet it shows only when the row has no **Undo**.

If the note is already as it was before the delete, for example after Ctrl+Z, the row says so and leaves. Nothing is written.

## Undo a move

A move changes two notes, and **Undo** puts both back at once.

- **The row is for the move you just made.** It leaves when you select another day, move another entry or dismiss it, but not while it has the keyboard focus. You lose nothing: the command **Undo the last deletion or move** still undoes the move.
- It works while each note is either as the move left it or as it was before, and writes only to the ones still as the move left them. The result is checked as for a deletion.
- **After Ctrl+Z in only one of the two notes**, the entry is in neither note, or in both. The row then says `Now in neither note.` or `Now in both notes.`, a notice says it too, and **Undo** finishes the job. The notice also comes when you deleted the moved entry yourself and the note is again as it was before the move: then dismiss the row. A row that had left comes back for this, and stays until it is resolved or you dismiss it. Dismissing it then ends the watch.
- After Ctrl+Z through several moves into one note, **Undo** can still put an entry back in the note it came from, as long as the plugin is sure that the other note has no form of it.
- When both notes are back as they were, by Ctrl+Z or by moving the entry back, the row leaves. It returns if a later Ctrl+Z takes the entry out of its note again.
- A daily note made for the move stays, as it was right after it was made. The plugin deletes no note you may be using.
- If the old note cannot be written during a move, because a sync or another app has locked it, the entry is in both notes. A notice says so, and **Undo** takes it out of the new one.

## When there is no Undo button

The row then gives a short reason, with the full explanation when you point at it.

| The row says | What it means |
| --- | --- |
| *The note changed since the delete.* / *A note changed since the move.* | Something in the note is different: another line, a sync, or a newer deletion you dismissed. Undo returns if the note becomes exactly as it was left. A deletion's row has **Copy lines**; a moved entry is still where you moved it, so you can move it back yourself |
| *First undo "…".* | A newer deletion or move touches the same note. Undo that one first |
| *The note was not found.* | It was renamed or deleted outside Obsidian. A note renamed or moved inside Obsidian is followed |
| *In neither note. Copy its lines.* | The moved entry is in neither note, and Undo is not available for it now. **Copy lines** has it as it was |
| *In both notes. Remove one.* | The moved entry is in both notes and one of them changed. Remove the one you do not want |

The rows are checked shortly after a note changes, and the note is read again when you press **Undo**. If it changed in between, nothing is written.

## Rows, order and limits

- In one note, deletions and moves are undone newest first, and each undo makes the next one possible. Those in different notes do not wait for each other. If a deletion waits for a move whose row has left, the command undoes that move.
- Only the newest row shows. A button such as `+2` in it opens the earlier ones. A row whose entry is in neither note is never folded away.
- Up to 100 deletions and moves are kept. Beyond that, the oldest move without a row goes first, then the oldest record that can no longer be undone, then the oldest. When the lines may be nowhere else, a notice offers them with **Copy lines**.
- The command undoes the newest one that can be undone, whether it has a row or not, and a notice says what it undid. For a move whose row has left, that notice stays until you click it.
- A deletion or a move made from a note's own menu also shows a notice with **Undo** for 20 seconds.
- A note with Windows line breaks (`\r\n`) comes back byte for byte while it is not open in an editor. Obsidian saves an open one with `\n`.
- A screen reader is told when a row appears, and when a row loses or regains its **Undo**.
