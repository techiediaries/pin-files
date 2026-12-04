# Pin Files

Pin files and folders to a **Pinned** view in the Explorer sidebar.

- Right-click a file/folder in the Explorer (or an editor tab) → **Pin**. Multi-select works.
- Pinned folders expand to show their contents.
- Hover a pinned item → pin icon to **Unpin**. Title bar button → **Unpin All**.
- Command palette: `Pin Files: Pin` pins the current file.
- Pins are saved per workspace in `.vscode/pinned.json`.

## Folders and subfolders (0.1.0)

Sort pins into your own folders, nested as deep as you like. Folders live
only in the Pinned view; nothing moves on disk.

- Title bar → **New Folder**. On a folder: **New Folder** (a subfolder), **Rename Folder**, **Move to Folder…**, **Delete Folder** (removes its pins from the view only).
- Explorer / tab menu → **Add to Pinned Folder…**: pick a folder or type a new path like `Docs/API`.
- Pinned item → **Move to Folder…**. Unpin removes it from that folder only; the same file can be in several folders.
- Drag and drop pins and folders between folders (drop on empty space = top level). Drag files from the Explorer onto a folder to pin them there.

Version `v1` (git tag) is the flat 0.0.3 before folders.

## Claude Code / MCP

The view refreshes whenever `.vscode/pinned.json` changes, so any tool can pin
things by editing it: `{ "pins": ["src/app.js", "docs"] }` (workspace-relative,
or absolute for paths outside the workspace).

With folders the file looks like
`{ "pins": ["README.md"], "groups": [{ "name": "Docs", "pins": ["docs/a.md"], "groups": [] }] }`.
Old flat files still load.

`mcp-server.js` is a dependency-free MCP server with `pin` / `unpin` (optional
`group`, e.g. `"Docs/API"`), `list_pinned` (tree), `clear_pinned`,
`create_group`, `rename_group`, `delete_group` and `move` tools:

    claude mcp add pin-files -s user -- node /path/to/pin-files/mcp-server.js

Tests: `npm test` (the shared model in `pins-model.js`).
