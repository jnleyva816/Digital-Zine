# Zines and Boards redesign: deleting boards, Update zine, board drag

Decided: owner, 4 Dec 2026, DIG-127.

- **Deleting a board moves its zines.** Zines built from the board move to the board the creator picks, so a board with zines can be deleted whenever another board exists. The last board still cannot be deleted.
- **"Delete the photos too"** deletes the board's photos and their stored files, and removes every page that shows them. The zines still move to the chosen board. A published zine left with no pages goes back to a draft.
- **"Update zine" saves straight to the live zine.** There is no separate draft copy, so there is no schema change. Before the first publish the editor shows Save and Publish; after it, Update zine replaces Save. Unsaved edits are the draft.
- **Boards are reordered by a hand-written pointer drag** on the card's handle, plus arrow keys on the handle and Move earlier / Move later in the ⋯ menu. No drag-and-drop dependency.
