# Pin Files Organizer

Keep the files and folders you use most in a **Pinned** view in the Explorer
sidebar, sorted into your own folders, by name or by date. Claude (or any MCP
client) can list your pins and organize them for you.

- Pin files and folders from anywhere, even outside the workspace.
- Your own folders and subfolders, drag and drop, default folders.
- Sort by name, date pinned or date modified; an automatic **By date** folder.
- A built-in MCP server: ask Claude to "organize my pins by project type".
- No dependencies, no telemetry. Pins are saved in `.vscode/pinned.json`.

Click the **ⓘ** button in the Pinned view's title bar to open this guide.

## Install

- **Marketplace**: search for *Pin Files Organizer* in the Extensions view, or
  `code --install-extension AhmedBouchefra.pin-files`.
- **From a .vsix**: download it from the GitHub releases, then Extensions view →
  `…` → **Install from VSIX…** (or `code --install-extension pin-files-<version>.vsix`).

The **Pinned** view appears in the Explorer sidebar. Requires VS Code 1.80 or later.

---

## 1. Pin and unpin

| To… | Do this |
|---|---|
| Pin a file or folder | Right-click it in the Explorer (or an editor tab) → **Add to Pinned**. Multi-select works. |
| Pin straight into a folder | Right-click → **Add to Pinned Folder…**, pick a folder or type a new path like `Docs/API`. |
| Pin by dragging | Drag files from the Explorer onto the Pinned view or onto one of its folders. |
| Pin the current file | Command palette → `Pin Files: Add to Pinned`. |
| Unpin | Hover a pin → pin icon, or right-click → **Remove from Pinned**. It is removed from that folder only. |
| Unpin everything | Title bar → **Unpin All** (asks first). |
| Find it in the Explorer | Right-click a pin → **Reveal in Explorer View**. |

Pinned folders expand to show what is inside them on disk.

## 2. Folders and subfolders

Folders exist only in the Pinned view: nothing moves on disk. Nest them as
deep as you like. The same file can sit in several folders.

| To… | Do this |
|---|---|
| Make a folder | Title bar → **New Folder** (folder-plus icon). |
| Make a subfolder | Hover a folder → folder-plus icon, or right-click → **New Folder**. |
| Rename / delete | Right-click the folder → **Rename Folder** / **Delete Folder**. Deleting removes its pins from the view only. |
| Move pins or folders | Drag them onto another folder (empty space = top level), or right-click → **Move to Folder…**. |

A folder's number is how many pins it holds, subfolders included.

### Default folders

A workspace whose Pinned view has no folders gets **Docs, Code, Config, Notes**
the first time, once (delete them and they stay deleted). Change the list in
Settings → `pinFiles.defaultFolders`. The view's **…** menu → **Add Default
Folders** adds any that are missing.

### "By date" folder

An automatic folder at the top lists every pin grouped into **Today,
Yesterday, This week, This month, Older**, by the date you pinned it. Each pin
shows the folder it really lives in; unpinning or moving it there acts on that
folder. You cannot drop into it: it is computed, not saved.

## Search

Click **🔍** in the Pinned view's title bar, or press **Shift+Alt+P**.

- Type to find any pin (by name, folder or path) or folder; **Enter** opens the
  pin (a pinned folder is revealed in the Explorer).
- The first line, **Filter the view by "…"**, keeps only the matching pins in the
  view, inside their folders. Picking a folder filters to that folder. Every word
  must match, in any order: `docs readme` finds `README.md` in the Docs folder.
- While a filter is on, the view says so at the top; click **✕** in the title
  bar to see everything again.

## 3. Sort

Title bar → **Sort…** (list icon):

| Choice | Order |
|---|---|
| Manual order | The order you pinned them in (default). |
| Name | A → Z, numbers in natural order. |
| Date pinned | Newest first. |
| Date modified | Newest file first. |

Folders stay above pins. A folder takes the date of the newest pin inside it,
so the folder you used last comes first. In the date modes each pin shows
"today", "yesterday", "3 days ago"…; hover any pin to see both dates. Sorting
only changes what you see. The view title shows the active sort, and each
workspace keeps its own choice.

Pins made before version 0.2.0 have no pinned date: they sort last and go to
**Older**.

## 4. Settings

| Setting | Default | What it does |
|---|---|---|
| `pinFiles.defaultFolders` | `["Docs", "Code", "Config", "Notes"]` | Folders for a workspace that has none. `/` makes subfolders (`Docs/API`). |
| `pinFiles.createDefaultFolders` | `true` | Create them automatically (once per workspace). |
| `pinFiles.dateFolders` | `true` | Show the automatic **By date** folder. |

## 5. Claude and other MCP clients

The extension ships a dependency-free MCP server that edits the same file the
view shows, so changes appear at once. It needs [Node.js](https://nodejs.org)
on your PATH.

**Set it up:** Pinned view title bar → `…` → **Copy MCP Setup Command**, then
paste the copied command in a terminal. It looks like:

    claude mcp add pin-files -s user -- node "<VS Code global storage>/ahmedbouchefra.pin-files/mcp/mcp-server.js"

The extension keeps that copy of the server up to date on every start, so the
path does not change when the extension updates. For other MCP clients, pick
**Copy JSON instead** in the same message to get an `mcpServers` block.

From a clone of this repository you can also point at it directly:
`claude mcp add pin-files -s user -- node /path/to/pin-files/mcp-server.js`.

Every tool takes an optional `workspace` (the folder open in VS Code; default:
the current project).

| Tool | What it does |
|---|---|
| `pin` / `unpin` | Pin or unpin `paths`, optionally in a `group` (`"Docs/API"`, created on pin). `unpin` with `everywhere: true` removes from every folder. |
| `list_pinned` | The tree. With `format: "json"`: each pin's folder, pinned and modified dates, kind (file / folder / missing), extension, project name, and guessed file and project types. |
| `create_group` / `rename_group` / `delete_group` | Manage folders. |
| `move` | `paths` and/or `groups` → `to`, or `moves: [{ path, from, to }]` for many destinations at once. |
| `organize` | Sort pins into folders automatically (below). |
| `clear_pinned` | Remove everything. |

### organize

Uses **names and dates only**; file contents are never read.

| `by` | Folders |
|---|---|
| `"date"` | `2026-12` from the date pinned (or the file date when unknown). `granularity`: `day` / `week` / `month` / `year`. `date_source`: `pinned` / `modified`. |
| `"type"` | The kind of file from its name and extension: Docs, Code, Config, Tests, Media, Data… else **Other**. |
| `"project"` | The kind of project from the project name (the first folder of the path, or the pinned folder): Games, Apps, Tools, Websites, Docs… then from the file name, else **Projects**. |

Options:

- `dry_run: true`: show the plan, change nothing.
- `scope`: `"unfiled"` (default) moves only top-level pins and leaves your own folders alone. `"all"` moves every pin.
- `into`: a parent folder for the new folders, e.g. `"By type"`.
- `rules`: your own words, checked first: `{ "Islamic": ["quran", "doua"], "Notes": [".org"] }` (a leading `.` means an extension).
- `remove_empty: true`: delete folders left empty.

You can simply ask Claude things like:

- "Organize my pins by project type."
- "Put my unfiled pins into monthly folders under By date."
- "Show me what organize by type would do, without changing anything."

For names the built-in words do not know, Claude can read `list_pinned` JSON,
judge each name itself and apply its plan with `move` `moves[]`.

## 6. The pins file

Pins are saved per workspace in `.vscode/pinned.json` (without an open folder,
in VS Code's workspace storage). Any tool can edit it; the view refreshes on
change.

```json
{
  "pins": ["README.md"],
  "added": { "README.md": "2026-12-04T10:00:00.000Z" },
  "groups": [
    { "name": "Docs", "created": "2026-12-04T10:00:00.000Z", "pins": ["docs/a.md"],
      "groups": [{ "name": "API", "pins": ["docs/api.md"] }] }
  ]
}
```

Paths are workspace-relative with `/`, or absolute outside the workspace.
`added`, `created` and `groups` are optional; the original flat
`{ "pins": [...] }` still loads.

## Privacy

Pin Files Organizer collects nothing and sends nothing anywhere. Everything
stays in `.vscode/pinned.json` and VS Code's local storage. The MCP server
runs on your machine and reads only file names and dates, never contents.

## Contributing, changes, license

- [CONTRIBUTING.md](CONTRIBUTING.md): how the code is laid out, tests, releases.
- [CHANGELOG.md](CHANGELOG.md): what changed in each version.
- Issues and ideas: [GitHub issues](https://github.com/techiediaries/pin-files/issues).
- [MIT license](LICENSE).
