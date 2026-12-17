const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const model = require('./pins-model');

// Pins live in <workspace>/.vscode/pinned.json so other tools (e.g. the MCP server) can edit them.
// Without an open folder, they fall back to workspaceState (same JSON shape, entries are URIs).
// Folders ("groups") are virtual: they exist only in this view. See pins-model.js for the shape.
const FILE = '.vscode/pinned.json';
const KEY = 'pinFiles.items';
const STATE_KEY = 'pinFiles.data';
const SORT_KEY = 'pinFiles.sort';
const DEFAULTS_KEY = 'pinFiles.defaultsCreated';
const SORT_LABELS = {
  manual: 'Manual order',
  name: 'Name',
  added: 'Date pinned (newest first)',
  modified: 'Date modified (newest first)',
};
const DND_MIME = 'application/vnd.code.tree.pinnedfiles';
const { Directory } = vscode.FileType;

function root() {
  const folders = vscode.workspace.workspaceFolders;
  return folders && folders.length ? folders[0].uri : undefined;
}

function toEntry(uri) {
  const r = root();
  if (!r) return uri.toString();
  const rel = path.relative(r.fsPath, uri.fsPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return uri.fsPath;
  return rel.split(path.sep).join('/');
}

function toUri(entry) {
  const r = root();
  if (!r) return vscode.Uri.parse(entry);
  return path.isAbsolute(entry) ? vscode.Uri.file(entry) : vscode.Uri.joinPath(r, entry);
}

const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

// "today", "yesterday", "3 days ago", else a short date.
function ago(ms) {
  if (!ms) return '';
  const day = 86400000;
  const start = new Date().setHours(0, 0, 0, 0);
  if (ms >= start) return 'today';
  if (ms >= start - day) return 'yesterday';
  const days = Math.ceil((start - ms) / day);
  if (days < 7) return `${days} days ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const fmt = (ms) => (ms ? new Date(ms).toLocaleString() : 'unknown');

function fileItem(uri, isDir, pin) {
  const item = new vscode.TreeItem(
    uri,
    isDir ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None
  );
  item.contextValue = pin ? 'pinned' : 'child';
  if (pin) {
    item.pin = pin; // { group: string, entry: string }
    item.id = `pin:${pin.group}\u0000${pin.entry}`;
    item.description = vscode.workspace.asRelativePath(vscode.Uri.joinPath(uri, '..'));
  }
  if (!isDir) item.command = { command: 'vscode.open', title: 'Open', arguments: [uri] };
  return item;
}

function groupItem(group, groupPath) {
  const item = new vscode.TreeItem(group.name, vscode.TreeItemCollapsibleState.Expanded);
  item.id = `group:${groupPath}`;
  item.groupPath = groupPath;
  item.contextValue = 'group';
  item.iconPath = new vscode.ThemeIcon('folder');
  const n = model.countPins(group);
  item.description = n ? String(n) : '';
  item.tooltip = groupPath;
  return item;
}

class PinnedProvider {
  constructor(state) {
    this.state = state;
    this._emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._emitter.event;
    this.dropMimeTypes = [DND_MIME, 'text/uri-list'];
    this.dragMimeTypes = ['text/uri-list'];
  }

  sortMode() {
    const m = this.state.get(SORT_KEY, 'manual');
    return model.SORT_MODES.includes(m) ? m : 'manual';
  }

  async read() {
    const r = root();
    if (!r) return model.normalize(this.state.get(STATE_KEY, { pins: this.state.get(KEY, []).map((p) => p.uri || p) }));
    try {
      const raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(r, FILE));
      return model.normalize(JSON.parse(Buffer.from(raw).toString('utf8')));
    } catch {
      return model.normalize({});
    }
  }

  async write(data) {
    const r = root();
    if (!r) {
      await this.state.update(STATE_KEY, data);
    } else {
      const json = JSON.stringify(model.serialize(data), null, 2) + '\n';
      await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(r, FILE), Buffer.from(json, 'utf8'));
    }
    this.refresh();
  }

  // Read, apply fn(data), write. Errors from the model become a message.
  async change(fn) {
    const data = await this.read();
    try {
      fn(data);
    } catch (e) {
      vscode.window.showErrorMessage(String(e.message || e));
      return;
    }
    await this.write(data);
  }

  refresh() {
    this._emitter.fire();
  }

  getTreeItem(item) {
    return item;
  }

  async getChildren(parent) {
    if (parent && parent.contextValue === 'dateRoot') {
      return model.dateBuckets(await this.read()).map((b) => {
        const item = new vscode.TreeItem(b.name, vscode.TreeItemCollapsibleState.Collapsed);
        item.id = `date:${b.name}`;
        item.bucket = b.name;
        item.contextValue = 'dateBucket';
        item.iconPath = new vscode.ThemeIcon('history');
        item.description = String(b.pins.length);
        return item;
      });
    }
    if (parent && parent.contextValue === 'dateBucket') {
      const bucket = model.dateBuckets(await this.read()).find((b) => b.name === parent.bucket);
      if (!bucket) return [];
      const stats = await statEntries(bucket.pins.map((p) => p.entry));
      return bucket.pins.map((p) => {
        const item = pinItem(p.entry, p.group, p.added, stats.get(p.entry), 'added');
        item.id = `date:${parent.bucket}\u0000${item.id}`;
        // Show which folder the pin lives in.
        if (stats.get(p.entry)) item.description = `${ago(p.added) || 'no date'} · ${p.group || 'top level'}`;
        return item;
      });
    }
    if (parent && parent.contextValue !== 'group') {
      try {
        const entries = await vscode.workspace.fs.readDirectory(parent.resourceUri);
        entries.sort(([a, ta], [b, tb]) => (tb & Directory) - (ta & Directory) || a.localeCompare(b));
        return entries.map(([name, type]) =>
          fileItem(vscode.Uri.joinPath(parent.resourceUri, name), (type & Directory) !== 0, null)
        );
      } catch {
        return [];
      }
    }
    const groupPath = parent ? parent.groupPath : '';
    // While a filter is on, the view shows only matching pins and the folders that hold them.
    const full = await this.read();
    const data = this.filter ? model.filterData(full, this.filter) : full;
    const node = model.findGroup(data, groupPath);
    if (!node) return [];
    const mode = this.sortMode();
    // Modification times of every pin under this node (folders sort by their newest file).
    const stats = await statAll(node);
    const sorted = model.sortNode(node, mode, (e) => (stats.get(e) ? stats.get(e).mtime : 0));
    const groups = sorted.groups.map((g) => groupItem(g, groupPath ? `${groupPath}/${g.name}` : g.name));
    const pins = sorted.pins.map((entry) =>
      pinItem(entry, groupPath, Date.parse(node.added[entry] || '') || 0, stats.get(entry), mode)
    );
    // The virtual "By date" folder sits on top of the root when enabled and something is pinned.
    const dated = !parent && !this.filter && config().get('dateFolders', true) && model.countPins(data) > 0;
    return [...(dated ? [dateRootItem()] : []), ...groups, ...pins];
  }

  // --- drag and drop -------------------------------------------------------
  handleDrag(items, dataTransfer) {
    const own = items
      .filter((i) => i.pin || i.groupPath)
      .map((i) => (i.pin ? { pin: i.pin } : { group: i.groupPath }));
    if (own.length) dataTransfer.set(DND_MIME, new vscode.DataTransferItem(own));
    const uris = items.filter((i) => i.resourceUri).map((i) => i.resourceUri.toString());
    if (uris.length) dataTransfer.set('text/uri-list', new vscode.DataTransferItem(uris.join('\r\n')));
  }

  async handleDrop(target, dataTransfer) {
    // Target folder: a group, the group of a pinned item, or the root.
    const to = !target ? '' : target.groupPath || (target.pin ? target.pin.group : null);
    if (to === null) return; // dropped on a file inside a pinned folder
    const own = dataTransfer.get(DND_MIME);
    if (own) {
      const moved = own.value;
      return this.change((data) => {
        // Move groups deepest first, so moving a parent and child together still works.
        for (const m of moved.filter((x) => x.group).sort((a, b) => b.group.length - a.group.length)) {
          if (model.findGroup(data, m.group)) model.moveGroup(data, m.group, to);
        }
        for (const m of moved.filter((x) => x.pin)) {
          if (m.pin.group !== to) model.movePins(data, m.pin.group, to, [m.pin.entry], same);
        }
      });
    }
    const list = dataTransfer.get('text/uri-list');
    if (!list) return;
    const uris = (await list.asString())
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('#'))
      .map((s) => vscode.Uri.parse(s));
    if (uris.length) await this.change((data) => model.addPins(data, to, uris.map(toEntry), same));
  }
}

const config = () => vscode.workspace.getConfiguration('pinFiles');

// A pinned file or folder. pinnedMs: when it was pinned (0 = unknown); st: FileStat or undefined (missing).
function pinItem(entry, groupPath, pinnedMs, st, mode) {
  const uri = toUri(entry);
  const item = fileItem(uri, !!st && (st.type & Directory) !== 0, { group: groupPath, entry });
  const date = mode === 'added' ? ago(pinnedMs) : mode === 'modified' && st ? ago(st.mtime) : '';
  if (!st) item.description = '(missing)';
  else if (date) item.description = `${date} · ${item.description}`;
  item.tooltip = `${uri.fsPath}\nPinned: ${fmt(pinnedMs)}\nModified: ${st ? fmt(st.mtime) : '(missing)'}`;
  return item;
}

function dateRootItem() {
  const item = new vscode.TreeItem('By date', vscode.TreeItemCollapsibleState.Collapsed);
  item.id = 'date:';
  item.contextValue = 'dateRoot';
  item.iconPath = new vscode.ThemeIcon('calendar');
  item.tooltip = 'Every pin, grouped by when it was pinned (automatic)';
  return item;
}

// entry -> FileStat (missing files are left out), for every pin in the node and its subfolders.
async function statAll(node) {
  const entries = [];
  const walk = (n) => {
    entries.push(...n.pins);
    n.groups.forEach(walk);
  };
  walk(node);
  return statEntries(entries);
}

async function statEntries(entries) {
  const stats = new Map();
  await Promise.all(
    [...new Set(entries)].map(async (e) => {
      try {
        stats.set(e, await vscode.workspace.fs.stat(toUri(e)));
      } catch {}
    })
  );
  return stats;
}

// Commands get (clicked, selected[]) — either Uris (Explorer) or TreeItems (Pinned view).
function selection(clicked, selected) {
  return selected && selected.length ? selected : clicked ? [clicked] : [];
}

function targetUris(clicked, selected) {
  const uris = selection(clicked, selected)
    .map((x) => x.resourceUri || x)
    .filter((x) => x instanceof vscode.Uri);
  if (!uris.length && vscode.window.activeTextEditor) uris.push(vscode.window.activeTextEditor.document.uri);
  return uris;
}

const NEW_FOLDER = '$(new-folder) New folder…';

// Pick an existing folder (or the root, or a new one). Returns a group path, or undefined if cancelled.
async function pickGroup(provider, { title, includeRoot }) {
  const paths = model.groupPaths(await provider.read());
  const items = [
    { label: NEW_FOLDER, value: null },
    ...(includeRoot ? [{ label: '$(root-folder) (top level)', value: '' }] : []),
    ...paths.map((p) => ({ label: `$(folder) ${p}`, value: p })),
  ];
  const picked = await vscode.window.showQuickPick(items, { title, placeHolder: 'Choose a folder' });
  if (!picked) return undefined;
  if (picked.value !== null) return picked.value;
  const name = await vscode.window.showInputBox({
    title: 'New folder',
    prompt: 'Folder path — use "/" for subfolders, e.g. Docs/API',
    validateInput: (v) => (v.trim() ? null : 'Enter a name'),
  });
  return name ? model.splitPath(name).join('/') : undefined;
}

async function askName(title, value) {
  return vscode.window.showInputBox({
    title,
    value,
    validateInput: (v) => (!v.trim() ? 'Enter a name' : v.includes('/') ? 'No "/" in a folder name' : null),
  });
}

// One-time move of pins saved by 0.0.1/0.0.2 (workspaceState) into pinned.json.
async function migrate(provider, state) {
  const r = root();
  const old = state.get(KEY, []);
  if (!r || !old.length) return;
  try {
    await vscode.workspace.fs.stat(vscode.Uri.joinPath(r, FILE));
  } catch {
    const data = model.normalize({});
    model.addPins(data, '', old.map((p) => toEntry(vscode.Uri.parse(p.uri || p))), same);
    await provider.write(data);
  }
  await state.update(KEY, undefined);
}

// The installed extension folder changes name with every version, so the MCP server is copied to
// a stable place (the extension's global storage) and MCP clients point there. Refreshed on each start.
const MCP_FILES = ['mcp-server.js', 'pins-model.js', 'package.json'];

function installMcpServer(context) {
  const dir = path.join(context.globalStorageUri.fsPath, 'mcp');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of MCP_FILES) fs.copyFileSync(path.join(context.extensionPath, f), path.join(dir, f));
  return path.join(dir, 'mcp-server.js');
}

function activate(context) {
  try {
    installMcpServer(context);
  } catch (e) {
    console.error('Pin Files: could not copy the MCP server', e);
  }
  const provider = new PinnedProvider(context.workspaceState);
  const view = vscode.window.createTreeView('pinnedFiles', {
    treeDataProvider: provider,
    dragAndDropController: provider,
    canSelectMany: true,
  });
  // Starter folders: created once per workspace, the first time its Pinned view has no folders.
  const defaultFolders = () => {
    const list = config().get('defaultFolders', model.DEFAULT_FOLDERS);
    return Array.isArray(list) ? list.filter((p) => typeof p === 'string') : model.DEFAULT_FOLDERS;
  };
  const autoDefaults = async () => {
    if (!config().get('createDefaultFolders', true) || context.workspaceState.get(DEFAULTS_KEY)) return;
    const data = await provider.read();
    if (!data.groups.length && model.addDefaultFolders(data, defaultFolders())) await provider.write(data);
    await context.workspaceState.update(DEFAULTS_KEY, true);
  };
  migrate(provider, context.workspaceState).then(autoDefaults, autoDefaults);
  const showSort = () => {
    const m = provider.sortMode();
    view.description = m === 'manual' ? undefined : `by ${SORT_LABELS[m].replace(/ \(.*\)/, '').toLowerCase()}`;
  };
  showSort();

  // --- search and filter ---------------------------------------------------
  provider.filter = '';
  const setFilter = async (text) => {
    provider.filter = String(text || '').trim();
    await vscode.commands.executeCommand('setContext', 'pinFiles.filtering', !!provider.filter);
    if (provider.filter) {
      const n = model.countPins(model.filterData(await provider.read(), provider.filter));
      view.message = `Filter: "${provider.filter}" — ${n} pin${n === 1 ? '' : 's'}. Clear it with ✕ in the title bar.`;
    } else {
      view.message = undefined;
    }
    provider.refresh();
  };

  // One search box over every pin and folder: pick a pin to open it, a folder or the first
  // line to filter the view.
  const search = async () => {
    const data = await provider.read();
    const pins = model.allPins(data).map((p) => ({
      label: `$(file) ${path.basename(p.entry)}`,
      description: p.group || 'top level',
      detail: p.entry,
      pin: p,
    }));
    const folders = model.groupPaths(data).map((g) => ({ label: `$(folder) ${g}`, description: 'folder', folder: g }));
    const qp = vscode.window.createQuickPick();
    qp.title = 'Search pins';
    qp.placeholder = 'Type to search pins and folders — Enter on the first line filters the view';
    qp.matchOnDescription = true;
    qp.matchOnDetail = true;
    qp.value = provider.filter;
    const filterLine = (v) => ({ label: `$(filter) Filter the view by "${v}"`, alwaysShow: true, filterText: v });
    const update = () => {
      const v = qp.value.trim();
      qp.items = [...(v ? [filterLine(v)] : []), ...pins, ...folders];
    };
    update();
    qp.onDidChangeValue(update);
    qp.onDidAccept(async () => {
      const it = qp.selectedItems[0];
      qp.hide();
      if (!it) return;
      if (it.filterText !== undefined) return setFilter(it.filterText);
      if (it.folder) return setFilter(it.folder);
      const uri = toUri(it.pin.entry);
      try {
        const st = await vscode.workspace.fs.stat(uri);
        if (st.type & Directory) await vscode.commands.executeCommand('revealInExplorer', uri);
        else await vscode.commands.executeCommand('vscode.open', uri);
      } catch {
        vscode.window.showWarningMessage(`Pin Files: not found: ${it.pin.entry}`);
      }
    });
    qp.onDidHide(() => qp.dispose());
    qp.show();
  };

  let timer;
  const refreshSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => provider.refresh(), 200);
  };
  const watcher = vscode.workspace.createFileSystemWatcher('**/*');
  watcher.onDidCreate(refreshSoon);
  watcher.onDidDelete(refreshSoon);
  watcher.onDidChange((uri) => (uri.path.endsWith(FILE) || provider.sortMode() === 'modified') && refreshSoon());

  const cmd = (id, fn) => vscode.commands.registerCommand(id, fn);

  context.subscriptions.push(
    view,
    watcher,
    vscode.workspace.onDidChangeWorkspaceFolders(refreshSoon),

    // Pin to the top level, or into the clicked folder when run from a folder in the view.
    cmd('pinFiles.pin', (c, s) => {
      const group = c && c.groupPath ? c.groupPath : '';
      const uris = targetUris(c && c.groupPath ? undefined : c, s && s.filter((x) => !x.groupPath));
      return provider.change((d) => model.addPins(d, group, uris.map(toEntry), same));
    }),
    cmd('pinFiles.pinToGroup', async (c, s) => {
      const uris = targetUris(c, s);
      const group = await pickGroup(provider, { title: 'Add to Pinned folder' });
      if (group === undefined) return;
      await provider.change((d) => model.addPins(d, group, uris.map(toEntry), same));
    }),
    // Unpin removes the pin from its own folder only.
    cmd('pinFiles.unpin', (c, s) => {
      const items = selection(c, s);
      const pins = items.filter((x) => x.pin).map((x) => x.pin);
      return provider.change((d) => {
        if (pins.length) {
          for (const p of pins) model.removePins(d, p.group, [p.entry], same);
        } else {
          // From the Explorer / command palette: unpin the file everywhere.
          const entries = targetUris(c, s).map(toEntry);
          for (const g of ['', ...model.groupPaths(d)]) model.removePins(d, g, entries, same);
        }
      });
    }),
    cmd('pinFiles.moveToGroup', async (c, s) => {
      const items = selection(c, s).filter((x) => x.pin || x.groupPath);
      if (!items.length) return;
      const to = await pickGroup(provider, { title: 'Move to folder', includeRoot: true });
      if (to === undefined) return;
      await provider.change((d) => {
        model.ensureGroup(d, to);
        for (const g of items.filter((x) => x.groupPath).map((x) => x.groupPath).sort((a, b) => b.length - a.length)) {
          model.moveGroup(d, g, to);
        }
        for (const p of items.filter((x) => x.pin).map((x) => x.pin)) {
          if (p.group !== to) model.movePins(d, p.group, to, [p.entry], same);
        }
      });
    }),
    cmd('pinFiles.newGroup', async (c) => {
      const parent = c && c.groupPath ? c.groupPath : '';
      const name = await askName(parent ? `New subfolder in ${parent}` : 'New folder');
      if (name) await provider.change((d) => model.addGroup(d, parent, name));
    }),
    cmd('pinFiles.renameGroup', async (c) => {
      if (!c || !c.groupPath) return;
      const name = await askName('Rename folder', c.label);
      if (name) await provider.change((d) => model.renameGroup(d, c.groupPath, name));
    }),
    cmd('pinFiles.deleteGroup', async (c, s) => {
      const paths = selection(c, s)
        .filter((x) => x.groupPath)
        .map((x) => x.groupPath);
      if (!paths.length) return;
      const ok = await vscode.window.showWarningMessage(
        `Delete ${paths.length === 1 ? `folder "${paths[0]}"` : `${paths.length} folders`} and the pins inside? Files on disk are not touched.`,
        { modal: true },
        'Delete'
      );
      if (ok !== 'Delete') return;
      await provider.change((d) => {
        for (const p of paths.sort((a, b) => b.length - a.length)) if (model.findGroup(d, p)) model.removeGroup(d, p);
      });
    }),
    // ⓘ button: open the bundled README as a rendered guide (plain text if the Markdown preview is unavailable).
    // Copies the command that adds the MCP server to Claude Code (or a JSON config for other clients).
    cmd('pinFiles.copyMcpSetup', async () => {
      let server;
      try {
        server = installMcpServer(context);
      } catch (e) {
        return vscode.window.showErrorMessage(`Pin Files: could not set up the MCP server: ${e.message}`);
      }
      const cli = `claude mcp add pin-files -s user -- node "${server}"`;
      await vscode.env.clipboard.writeText(cli);
      const json = 'Copy JSON instead';
      const pick = await vscode.window.showInformationMessage(
        'Copied the Claude Code command that adds the Pin Files MCP server. Paste it in a terminal (needs Node.js).',
        json
      );
      if (pick === json) {
        const config = { mcpServers: { 'pin-files': { command: 'node', args: [server] } } };
        await vscode.env.clipboard.writeText(JSON.stringify(config, null, 2));
        vscode.window.showInformationMessage('Copied an mcpServers JSON block for other MCP clients.');
      }
    }),
    cmd('pinFiles.help', async () => {
      const files = await vscode.workspace.fs.readDirectory(context.extensionUri);
      const readme = files.find(([n]) => /^readme\.md$/i.test(n));
      if (!readme) return vscode.window.showErrorMessage('Pin Files: the guide (README.md) is missing.');
      const uri = vscode.Uri.joinPath(context.extensionUri, readme[0]);
      try {
        await vscode.commands.executeCommand('markdown.showPreview', uri);
      } catch {
        await vscode.window.showTextDocument(uri, { preview: true });
      }
    }),
    cmd('pinFiles.addDefaultFolders', async () => {
      let n = 0;
      await provider.change((d) => (n = model.addDefaultFolders(d, defaultFolders())));
      vscode.window.showInformationMessage(n ? `Added ${n} default folder(s).` : 'The default folders are already there.');
    }),
    vscode.workspace.onDidChangeConfiguration((e) => e.affectsConfiguration('pinFiles') && provider.refresh()),
    cmd('pinFiles.search', search),
    cmd('pinFiles.clearFilter', () => setFilter('')),
    cmd('pinFiles.sort', async () => {
      const current = provider.sortMode();
      const picked = await vscode.window.showQuickPick(
        model.SORT_MODES.map((m) => ({ label: SORT_LABELS[m], description: m === current ? '✓ current' : '', value: m })),
        { title: 'Sort pins and folders', placeHolder: 'Folders are listed first, then pins' }
      );
      if (!picked) return;
      await context.workspaceState.update(SORT_KEY, picked.value);
      showSort();
      provider.refresh();
    }),
    cmd('pinFiles.clear', async () => {
      const ok = await vscode.window.showWarningMessage('Remove all pins and folders?', { modal: true }, 'Unpin All');
      if (ok === 'Unpin All') await provider.write(model.normalize({}));
    }),
    cmd('pinFiles.reveal', (c) => vscode.commands.executeCommand('revealInExplorer', c.resourceUri || c))
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
