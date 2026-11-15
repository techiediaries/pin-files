# Pin Files

Pin files and folders to a **Pinned** view in the Explorer sidebar.

- Right-click a file/folder in the Explorer (or an editor tab) → **Pin**. Multi-select works.
- Pinned folders expand to show their contents.
- Hover a pinned item → pin icon to **Unpin**. Title bar button → **Unpin All**.
- Command palette: `Pin Files: Pin` pins the current file.
- Pins are saved per workspace in `.vscode/pinned.json`.

## Claude Code / MCP

The view refreshes whenever `.vscode/pinned.json` changes, so any tool can pin
things by editing it: `{ "pins": ["src/app.js", "docs"] }` (workspace-relative,
or absolute for paths outside the workspace).

`mcp-server.js` is a dependency-free MCP server with `pin`, `unpin`,
`list_pinned` and `clear_pinned` tools:

    claude mcp add pin-files -s user -- node /path/to/pin-files/mcp-server.js
