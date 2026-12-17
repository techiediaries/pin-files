# Changelog

All notable changes to Pin Files Organizer. Each version has a git tag.

## 0.7.0 — 2026-12-17

### Added

- **Search Pins** (🔍 in the Pinned view's title bar, `Shift+Alt+P`): find any pin or
  folder by name, folder or path and open it.
- **Filter** the view to the matching pins (first line of the search, or pick a
  folder); **✕** in the title bar clears it.

## 0.6.1 — 2026-12-13

- Publisher is now **AhmedBouchefra** (the Marketplace publisher ID), so the
  extension id is `AhmedBouchefra.pin-files`. First Marketplace release.
  If you installed an earlier .vsix (`techiediaries.pin-files`), uninstall it:
  your pins are kept, they live in `.vscode/pinned.json`.

## 0.6.0 — 2026-12-13

- **Copy MCP Setup Command** (title bar `…` menu): copies the `claude mcp add …`
  command, or an `mcpServers` JSON block for other clients. The extension keeps
  a copy of the MCP server in its global storage, so the path survives updates.
- Ready for the Marketplace: icon, full MIT license, changelog, contributing
  guide, repository links. Display name is now **Pin Files Organizer** (the name
  "Pin Files" is taken on the Marketplace); the extension id was
  `techiediaries.pin-files` until 0.6.1.

## 0.5.0 — 2026-12-04

- README rewritten as a full user guide.
- **ⓘ Guide** button in the Pinned view opens it inside VS Code.

## 0.4.0 — 2026-12-04

- MCP `organize` tool: sort pins into folders by date, by file type (from the
  file name) or by project type (from the project name). Options: `dry_run`,
  `scope`, `into`, `rules`, `remove_empty`.
- `list_pinned` with `format: "json"`: dates, kind, extension, project and
  guessed types for every pin.
- `move` takes `moves: [{ path, from, to }]` to apply a whole plan at once.

## 0.3.0 — 2026-12-04

- Default folders (Docs, Code, Config, Notes) for a workspace with none;
  settings `pinFiles.defaultFolders` and `pinFiles.createDefaultFolders`;
  **Add Default Folders** command.
- Automatic **By date** folder: Today, Yesterday, This week, This month, Older
  (setting `pinFiles.dateFolders`).

## 0.2.0 — 2026-12-04

- **Sort…**: manual order, name, date pinned, date modified.
- Pins and folders record when they were added.

## 0.1.0 — 2026-12-04

- Your own folders and subfolders in the Pinned view, drag and drop,
  **Move to Folder…**, **Add to Pinned Folder…**.
- MCP tools `create_group`, `rename_group`, `delete_group`, `move`; `pin` /
  `unpin` take a folder.

## 0.0.3 — 2026-10-22 (tag `v1`)

- Flat list of pins saved in `.vscode/pinned.json`, pinned folders expand,
  MCP server with `pin`, `unpin`, `list_pinned`, `clear_pinned`.
