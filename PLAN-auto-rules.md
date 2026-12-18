# Plan — auto-organize rules (0.8.0)

Status: **proposal, waiting for the owner's OK.** Return point: tag `v0.7.0`.

## Goal

Pins that look like to-dos go into a **Tasks** folder by themselves, using
rules the user can change. A **Reorganize** button applies the rules again, a
**Settings** button opens them, and the default list can be restored anytime.

## 1. Rules (one setting, editable)

`pinFiles.rules`: an ordered list; the first rule that matches wins.

```json
"pinFiles.rules": [
  {
    "folder": "Tasks",
    "names":   ["todo", "todos", "to-do", "tasks", "task", "backlog", "fixme", "checklist", "roadmap"],
    "markers": ["TODO:", "TODO(", "@todo", "FIXME:", "XXX:", "HACK:", "- [ ]", "* [ ]"]
  }
]
```

- **names**: words looked for in the file or folder **name** (any case, whole word
  or part of a longer word: `TODO-BUGS.md`, `todo.md`, `my-tasks.txt`).
- **markers**: text looked for **inside** text files (`TODO:` comments,
  Markdown checkboxes `- [ ]`…). A file name cannot hold `todo:` (the colon is
  not allowed on Windows), so this is how "todo:" is caught.
- Add more rules for other folders, e.g. `{ "folder": "Ideas", "names": ["idea", "brainstorm"] }`.
- The folder is created when needed; `Work/Tasks` makes subfolders.

## 2. When rules run

- **On new pins** (setting `pinFiles.autoOrganize`, default on): a pin added
  at the **top level** goes straight to its rule's folder. A pin you put in a
  folder yourself is never moved.
- **Reorganize button** (⟳ in the title bar): applies the rules to all
  **top-level** pins, shows how many moved, with an **Undo** button.
  Pins already in your folders stay where they are.

## 3. Settings, reset

- **⚙ Settings** button in the title bar `…` menu: opens VS Code settings
  filtered to this extension.
- **Reset Rules to Defaults** command (in the same menu and in Settings):
  asks first, then restores the list above.
- Reading contents: `pinFiles.rules.scanContents` (default on); only text files,
  only the first 256 KB, local only, nothing leaves the machine.
  (The README's privacy line changes from "names only" to "names, plus contents
  for the marker check when on".)

## 4. Under the hood

- `pins-model.js`: `DEFAULT_RULES`, `matchRule(rules, name, text)`,
  `planRuleMoves(...)` — pure, with tests.
- `extension.js`: hook on pin / drop / Add to Pinned, the ⟳ and ⚙ buttons,
  the reset command, reading the first 256 KB of text files.
- MCP: `organize` gets `by: "rules"` (same rules, passed as `rules` or the defaults).
- README section, CHANGELOG, version **0.8.0**, tag, `.vsix`, GitHub release.

## Questions for the owner

1. **Read contents** for markers like `TODO:` (default on)? Or names only?
2. Folder name: **Tasks** (you already have a Tasks folder in darjs) or **Todos**?
3. **Reorganize**: top-level pins only (proposed), or also pins already in your folders?
