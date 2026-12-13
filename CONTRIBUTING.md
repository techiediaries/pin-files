# Contributing

Thanks for helping. Issues and pull requests are welcome.

## Layout

| File | Role |
|---|---|
| `pins-model.js` | Pure data model of `.vscode/pinned.json` (folders, dates, sorting, organizing). No `vscode` import: shared by the extension and the MCP server. |
| `extension.js` | The VS Code side: the Pinned tree view, commands, drag and drop, settings. |
| `mcp-server.js` | Dependency-free stdio MCP server that edits the same file. |
| `test/pins-model.test.js` | Tests for the model (`node --test`). |

Put new logic in `pins-model.js` when it does not need VS Code, so both sides
share it and it can be tested.

## Run and test

```bash
npm test                                   # model tests, no dependencies needed
npx @vscode/vsce package                   # build pin-files-<version>.vsix
code --install-extension pin-files-<version>.vsix --force
```

Reload the VS Code window after installing. To try the MCP server by hand,
send it JSON-RPC lines on stdin, e.g.

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node mcp-server.js
```

## Releasing

1. Bump `version` in `package.json`, add a section to `CHANGELOG.md`.
2. `npm test`, then build and try the `.vsix`.
3. Commit, tag `v<version>`, push the commit and the tag.
4. `npx @vscode/vsce publish` (needs a Marketplace token for the `AhmedBouchefra` publisher).

## Rules of thumb

- `.vscode/pinned.json` must stay backward compatible: older files have to load.
- The MCP tools read names and dates only, never file contents.
- No runtime dependencies.
