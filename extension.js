const vscode = require('vscode');
const path = require('path');

// Pins live in <workspace>/.vscode/pinned.json so other tools (e.g. the MCP server) can edit them.
// Without an open folder, they fall back to workspaceState.
const FILE = '.vscode/pinned.json';
const KEY = 'pinFiles.items';
const { Directory } = vscode.FileType;

function root() {
  const folders = vscode.workspace.workspaceFolders;
  return folders && folders.length ? folders[0].uri : undefined;
}

function toEntry(uri, r) {
  const rel = path.relative(r.fsPath, uri.fsPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return uri.fsPath;
  return rel.split(path.sep).join('/');
}

function makeItem(uri, isDir, pinned) {
  const item = new vscode.TreeItem(
    uri,
    isDir ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None
  );
  item.contextValue = pinned ? 'pinned' : 'child';
  if (pinned) item.description = vscode.workspace.asRelativePath(vscode.Uri.joinPath(uri, '..'));
  if (!isDir) item.command = { command: 'vscode.open', title: 'Open', arguments: [uri] };
  return item;
}

class PinnedProvider {
  constructor(state) {
    this.state = state;
    this._emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._emitter.event;
  }

  async readPins() {
    const r = root();
    if (!r) return this.state.get(KEY, []).map((p) => vscode.Uri.parse(p.uri || p));
    try {
      const raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(r, FILE));
      const data = JSON.parse(Buffer.from(raw).toString('utf8'));
      return (data.pins || []).map((p) => (path.isAbsolute(p) ? vscode.Uri.file(p) : vscode.Uri.joinPath(r, p)));
    } catch {
      return [];
    }
  }

  async writePins(uris) {
    const r = root();
    if (!r) {
      await this.state.update(KEY, uris.map((u) => u.toString()));
    } else {
      const json = JSON.stringify({ pins: uris.map((u) => toEntry(u, r)) }, null, 2) + '\n';
      await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(r, FILE), Buffer.from(json, 'utf8'));
    }
    this.refresh();
  }

  refresh() {
    this._emitter.fire();
  }

  async pin(uris) {
    const pins = await this.readPins();
    const keys = new Set(pins.map((u) => u.toString()));
    for (const uri of uris) if (!keys.has(uri.toString())) pins.push(uri);
    await this.writePins(pins);
  }

  async unpin(uris) {
    const keys = new Set(uris.map((u) => u.toString()));
    await this.writePins((await this.readPins()).filter((u) => !keys.has(u.toString())));
  }

  getTreeItem(item) {
    return item;
  }

  async getChildren(parent) {
    if (!parent) {
      const pins = await this.readPins();
      return Promise.all(
        pins.map(async (uri) => {
          try {
            return makeItem(uri, ((await vscode.workspace.fs.stat(uri)).type & Directory) !== 0, true);
          } catch {
            const item = makeItem(uri, false, true);
            item.description = '(missing)';
            return item;
          }
        })
      );
    }
    try {
      const entries = await vscode.workspace.fs.readDirectory(parent.resourceUri);
      entries.sort(([a, ta], [b, tb]) => (tb & Directory) - (ta & Directory) || a.localeCompare(b));
      return entries.map(([name, type]) =>
        makeItem(vscode.Uri.joinPath(parent.resourceUri, name), (type & Directory) !== 0, false)
      );
    } catch {
      return [];
    }
  }
}

// Commands get (clicked, selected[]) — either Uris (Explorer) or TreeItems (Pinned view).
function targets(clicked, selected) {
  const list = selected && selected.length ? selected : clicked ? [clicked] : [];
  const uris = list.map((x) => x.resourceUri || x).filter((x) => x instanceof vscode.Uri);
  if (!uris.length && vscode.window.activeTextEditor) uris.push(vscode.window.activeTextEditor.document.uri);
  return uris;
}

// One-time move of pins saved by 0.0.1/0.0.2 (workspaceState) into pinned.json.
async function migrate(provider, state) {
  const r = root();
  const old = state.get(KEY, []);
  if (!r || !old.length) return;
  try {
    await vscode.workspace.fs.stat(vscode.Uri.joinPath(r, FILE));
  } catch {
    await provider.writePins(old.map((p) => vscode.Uri.parse(p.uri || p)));
  }
  await state.update(KEY, undefined);
}

function activate(context) {
  const provider = new PinnedProvider(context.workspaceState);
  const view = vscode.window.createTreeView('pinnedFiles', { treeDataProvider: provider, canSelectMany: true });
  migrate(provider, context.workspaceState);

  let timer;
  const refreshSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => provider.refresh(), 200);
  };
  const watcher = vscode.workspace.createFileSystemWatcher('**/*');
  watcher.onDidCreate(refreshSoon);
  watcher.onDidDelete(refreshSoon);
  watcher.onDidChange((uri) => uri.path.endsWith(FILE) && refreshSoon());

  context.subscriptions.push(
    view,
    watcher,
    vscode.workspace.onDidChangeWorkspaceFolders(refreshSoon),
    vscode.commands.registerCommand('pinFiles.pin', (c, s) => provider.pin(targets(c, s))),
    vscode.commands.registerCommand('pinFiles.unpin', (c, s) => provider.unpin(targets(c, s))),
    vscode.commands.registerCommand('pinFiles.clear', () => provider.writePins([])),
    vscode.commands.registerCommand('pinFiles.reveal', (c) => vscode.commands.executeCommand('revealInExplorer', c.resourceUri || c))
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
