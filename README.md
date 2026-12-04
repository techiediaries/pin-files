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

## Sort by name or date (0.2.0)

Title bar → **Sort…**: Manual order, Name, Date pinned (newest first) or
Date modified (newest first). Folders stay above pins; a folder takes the date
of the newest pin inside, so the folder you used last comes first. In the date
modes each pin shows "today", "yesterday", "3 days ago"…; hover shows both dates.
The choice is kept per workspace. Pins made before 0.2.0 have no pinned date
and sort last.

## Default folders and date folders (0.3.0)

- **Default folders**: a workspace whose Pinned view has no folders gets
  Docs, Code, Config and Notes, once. Change the list in Settings →
  `pinFiles.defaultFolders` (subfolders: `Docs/API`); turn it off with
  `pinFiles.createDefaultFolders`. The view's `…` menu → **Add Default Folders**
  adds any that are missing.
- **By date**: an automatic folder on top with every pin grouped into Today,
  Yesterday, This week, This month and Older (by date pinned). Each pin shows the
  folder it lives in; unpinning it there removes it from that folder. Turn it
  off with `pinFiles.dateFolders`.

## Organize with Claude / MCP (0.4.0)

Names and dates only — file contents are never read.

- `list_pinned` with `format: "json"`: every pin with its folder, pinned and
  modified dates, kind, extension, project name (first folder of its path),
  and guessed types for the file and its project.
- `organize` with `by`:
  - `"date"`: folders like `2026-12` (`granularity`: day / week / month / year;
    `date_source`: pinned or modified).
  - `"type"`: kind of file from its name (Docs, Code, Config, Tests, Media, Data…; else Other).
  - `"project"`: kind of project from the project name (Games, Apps, Tools,
    Websites, Docs…), else from the file name, else Projects.
  - Options: `into` (parent folder, e.g. `By type`), `scope` (`unfiled` = top-level
    pins only, the default; `all`), `rules` (`{ "Islamic": ["quran", "doua"] }`,
    checked first), `remove_empty`, `dry_run` (preview).
- `move` with `moves: [{ path, from, to }]`: apply your own plan in one call.

Ask Claude e.g. "organize my pins by project type" — it can use `organize`, or
read `list_pinned` JSON and judge each name itself, then `move` them.

Version `v1` (git tag) is the flat 0.0.3 before folders.

## Claude Code / MCP

The view refreshes whenever `.vscode/pinned.json` changes, so any tool can pin
things by editing it: `{ "pins": ["src/app.js", "docs"] }` (workspace-relative,
or absolute for paths outside the workspace).

With folders the file looks like
`{ "pins": ["README.md"], "added": { "README.md": "<ISO date>" }, "groups": [{ "name": "Docs", "created": "<ISO date>", "pins": ["docs/a.md"] }] }`.
`added` and `created` are optional.
Old flat files still load.

`mcp-server.js` is a dependency-free MCP server with `pin` / `unpin` (optional
`group`, e.g. `"Docs/API"`), `list_pinned` (tree), `clear_pinned`,
`create_group`, `rename_group`, `delete_group`, `move` and `organize` tools:

    claude mcp add pin-files -s user -- node /path/to/pin-files/mcp-server.js

Tests: `npm test` (the shared model in `pins-model.js`).
