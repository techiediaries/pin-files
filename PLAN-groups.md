# Plan — folders and subfolders in the Pinned view (0.1.0)

Return point: tag `v1` (= 0.0.3, flat list of pins).

## Goal
Let the user sort pins into their own folders ("groups"), nested to any depth.
Groups are virtual: they exist only in the Pinned view, not on disk.

## Data (`.vscode/pinned.json`) — backward compatible
```json
{
  "pins": ["README.md"],
  "groups": [
    { "name": "Docs", "pins": ["docs/a.md"], "groups": [
      { "name": "API", "pins": ["docs/api.md"], "groups": [] }
    ] }
  ]
}
```
- Old files (`{ "pins": [...] }`) still load: no groups.
- A group is addressed by its path: `Docs/API`. Names are unique among siblings, no `/`.
- The same file may be pinned in several groups.

## Shared core: `pins-model.js` (pure, no vscode)
Used by both the extension and the MCP server, so they cannot drift:
normalize, findGroup, ensureGroup (creates the path), addPins, removePins,
addGroup, renameGroup, removeGroup, moveGroup, movePin, listing as a tree.
Tested with `node --test` (`test/pins-model.test.js`).

## Extension
- View: groups first (folder icon, collapsible), then pins, inside each group.
- Title bar: **New Folder**. Group menu: **New Subfolder**, **Rename**, **Delete** (asks; deletes its pins from the view, not from disk).
- Explorer/tab menu: **Add to Pinned** (root) and **Add to Pinned Folder…** (pick or create a folder).
- Pinned item menu: **Move to Folder…**, Unpin (removes it from that folder only).
- Drag and drop inside the view: pins and folders onto a folder (or onto empty space = root).
  Drop files from the Explorer onto a folder pins them there.

## MCP server
- `pin` / `unpin` take an optional `group` (`"Docs/API"`; created on pin).
- `list_pinned` shows the tree.
- New: `create_group`, `rename_group`, `delete_group`, `move_pin`.

## Steps
1. Tag `v1` on the current commit, push the tag.
2. `pins-model.js` + tests.
3. Extension and MCP server on top of it; README.
4. Bump to 0.1.0, build the .vsix, install it locally, commit, push.
