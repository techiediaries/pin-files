# Session continuity — Pin Files Organizer → Chrome add-on

Written 2026-12-15 for a **new** Claude Code session. Read this first. The new
session's job: **create a Chrome extension (Manifest V3) based on, or inspired
by, the Pin Files Organizer VS Code extension.** Do not change the VS Code
extension from that session unless the user asks: it is finished and released.

## 1. What already exists (the VS Code extension)

- **Folder:** `C:\Users\pc\Documents\pin-files` (Windows 10, French locale, Node 22 portable, Git Bash + PowerShell).
- **Repo:** `techiediaries/pin-files` on GitHub (**private**), branch `main`, push to `origin`.
- **Marketplace:** publisher **`AhmedBouchefra`**, id `AhmedBouchefra.pin-files`,
  display name **Pin Files Organizer** ("Pin Files" is taken). Version **0.6.1**;
  the user uploads the `.vsix` through the Marketplace web page (no vsce token on the PC).
- **Tags:** one per version: `v1` (0.0.3), `v0.1.0` … `v0.6.1`. GitHub releases v0.6.0, v0.6.1 carry the `.vsix`.
- **Docs:** `README.md` (user guide), `CHANGELOG.md`, `CONTRIBUTING.md`, `TODO.md` (publishing steps, public-repo decision), `LICENSE` (MIT).

### Files

| File | Role |
|---|---|
| `pins-model.js` | **Pure model** (no `vscode` import): folders/subfolders, dates, sort, date buckets, default folders, organize by date/type/project. Reuse this in the Chrome add-on. |
| `extension.js` | VS Code tree view "Pinned", commands, drag and drop, settings, ⓘ guide, MCP setup command. |
| `mcp-server.js` | Dependency-free stdio MCP server editing `.vscode/pinned.json`. |
| `test/pins-model.test.js` | 16 tests, `npm test` (`node --test`). |
| `images/icon.svg` / `icon.png` | Icon: blue rounded square, yellow folder, red pin. Rendered with Edge headless at 128px. |

### Data shape (`.vscode/pinned.json`)

```json
{ "pins": ["README.md"], "added": { "README.md": "<ISO>" },
  "groups": [{ "name": "Docs", "created": "<ISO>", "pins": ["docs/a.md"], "added": {}, "groups": [] }] }
```

Folders are addressed by path (`Docs/API`), virtual (view only), names unique
among siblings, the same item may be in several folders. Old flat `{ pins }` files load.

### Features to carry over (map them to browser tabs / URLs)

1. Pin items, unpin (from one folder only), unpin all (asks first).
2. Own folders and subfolders: new, rename, move, delete; drag and drop.
3. Sort: manual / name / date pinned / date modified (browser: last visited?).
4. Default folders (setting) and an automatic **By date** folder (Today, Yesterday, This week, This month, Older).
5. Organize automatically by date, by type (from the name) or by project (from the name) — `classifyName`, `projectOf`, `dateFolder`, `planMoves` in `pins-model.js`; for URLs, the domain is the natural "project".
6. Built-in guide (ⓘ button). No telemetry; names and dates only.

## 2. Suggested start for the Chrome add-on (to confirm with the user)

- **New folder and its own git repo**, e.g. `C:\Users\pc\Documents\pin-tabs-chrome` (name to agree). Copy `pins-model.js` in (it is pure JS; it uses `process.platform` only in `sameDefault`: guard it with `typeof process !== 'undefined'`).
- **Manifest V3**: side panel (`chrome.sidePanel`) or popup listing folders + pins; pin the current tab via action button, context menu and a keyboard command; store data in `chrome.storage.sync` (small) or `local` (larger), same JSON shape with URLs as entries plus titles/favicons.
- Drag and drop in the panel, import/export JSON, "open all in folder", optional "organize by domain".
- Load unpacked from `chrome://extensions` (developer mode) to test; Chrome Web Store needs a developer account (one-time fee) — **a user step**, like the Marketplace was.
- First step in the new session: write a short PLAN.md and ask the user to confirm the scope and name before coding.

## 3. How the user wants work done

- **Short, simple answers.** Plan first when asked; tag a return point (`git tag`) **before every update**; atomic commits; push to a **private** repo without asking (ask before anything public).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never publish secrets; commits carry the user's email, so ask before making a repo public.
- Add a task with relative links to the master TODO: `C:\Users\pc\Documents\ahmedbouchefra2\___socialmedia\apps-v2.md` (🔨 In progress). Do not commit that repo (the user keeps uncommitted edits there).
- Git Bash gotcha: `/tmp/...` in scripts resolves differently for Node — use the scratchpad with `C:/...` paths. Heredocs mangle `\\` — use the Write/Edit tools for code with backslashes.

## 4. State of this session at handoff

- Everything committed and pushed (`ddb1ead`, tag `v0.6.1`). No open edits in `pin-files`.
- Open for the user: upload `pin-files-0.6.1.vsix` on the Marketplace; decide whether the repo goes public (see `TODO.md`).
- Claude memory note for this project: `pin-files-extension.md` in the darjs project memory.

## 5. Prompt to paste in the new session

> Read `C:\Users\pc\Documents\pin-files\SESSION-CONTINUITY.md`. Then plan a
> Chrome extension (Manifest V3) inspired by Pin Files Organizer: pin tabs/URLs
> into folders and subfolders, sort by name/date, auto "By date" folder,
> organize by domain. Reuse `pins-model.js`. Make a new folder with its own git
> repo, write PLAN.md, and ask me to confirm the name and scope before coding.
