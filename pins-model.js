// Pure data model of .vscode/pinned.json, shared by the extension and the MCP server.
// Shape: { pins: string[], added?: { [entry]: ISO date }, groups: [{ name, created?: ISO date, pins, added?, groups }] }
// `added` holds when each pin was pinned; `created` when a folder was made (both missing in older files).
// A group is addressed by its path: "Docs/API" ('' or [] = the root).
// Functions mutate the data they are given and throw an Error with a readable message.

const now = () => new Date().toISOString();
const sameDefault = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

function normalize(raw) {
  const node = (n) => {
    const pins = Array.isArray(n && n.pins) ? n.pins.filter((p) => typeof p === 'string') : [];
    const added = {};
    if (n && n.added && typeof n.added === 'object') {
      for (const p of pins) if (typeof n.added[p] === 'string') added[p] = n.added[p];
    }
    return {
      pins,
      added,
      groups: Array.isArray(n && n.groups)
        ? n.groups
            .filter((g) => g && typeof g.name === 'string' && g.name)
            .map((g) => ({ name: g.name, ...(typeof g.created === 'string' ? { created: g.created } : {}), ...node(g) }))
        : [],
    };
  };
  return node(raw);
}

function splitPath(groupPath) {
  if (Array.isArray(groupPath)) return groupPath;
  return String(groupPath || '').split('/').map((s) => s.trim()).filter(Boolean);
}

function checkName(name) {
  const n = String(name || '').trim();
  if (!n) throw new Error('Folder name is empty.');
  if (n.includes('/')) throw new Error('Folder name cannot contain "/".');
  return n;
}

function findGroup(data, groupPath) {
  let node = data;
  for (const name of splitPath(groupPath)) {
    node = node.groups.find((g) => g.name === name);
    if (!node) return undefined;
  }
  return node;
}

function getGroup(data, groupPath) {
  const g = findGroup(data, groupPath);
  if (!g) throw new Error(`No folder "${splitPath(groupPath).join('/')}".`);
  return g;
}

function ensureGroup(data, groupPath) {
  let node = data;
  for (const name of splitPath(groupPath).map(checkName)) {
    let next = node.groups.find((g) => g.name === name);
    if (!next) node.groups.push((next = { name, created: now(), pins: [], added: {}, groups: [] }));
    node = next;
  }
  return node;
}

// dates: optional { [entry]: ISO } to keep (used when moving); new pins get now().
function addPins(data, groupPath, entries, same = sameDefault, dates = {}) {
  const g = ensureGroup(data, groupPath);
  for (const e of entries) {
    if (g.pins.some((x) => same(x, e))) continue;
    g.pins.push(e);
    g.added[e] = dates[e] || now();
  }
  return g;
}

// Returns the removed entries' dates ({ [entry]: ISO }).
function removePins(data, groupPath, entries, same = sameDefault) {
  const g = getGroup(data, groupPath);
  const removed = {};
  g.pins = g.pins.filter((x) => {
    if (!entries.some((e) => same(x, e))) return true;
    if (g.added[x]) removed[x] = g.added[x];
    delete g.added[x];
    return false;
  });
  return removed;
}

function addGroup(data, parentPath, name) {
  const parent = getGroup(data, parentPath);
  const n = checkName(name);
  if (parent.groups.some((g) => g.name === n)) throw new Error(`Folder "${n}" already exists here.`);
  const g = { name: n, created: now(), pins: [], added: {}, groups: [] };
  parent.groups.push(g);
  return g;
}

function parentOf(data, groupPath) {
  const parts = splitPath(groupPath);
  if (!parts.length) throw new Error('The root is not a folder.');
  const parent = getGroup(data, parts.slice(0, -1));
  const index = parent.groups.findIndex((g) => g.name === parts[parts.length - 1]);
  if (index < 0) throw new Error(`No folder "${parts.join('/')}".`);
  return { parent, index };
}

function renameGroup(data, groupPath, newName) {
  const { parent, index } = parentOf(data, groupPath);
  const n = checkName(newName);
  if (parent.groups.some((g, i) => i !== index && g.name === n)) throw new Error(`Folder "${n}" already exists here.`);
  parent.groups[index].name = n;
  return parent.groups[index];
}

function removeGroup(data, groupPath) {
  const { parent, index } = parentOf(data, groupPath);
  return parent.groups.splice(index, 1)[0];
}

function moveGroup(data, groupPath, toParentPath) {
  const from = splitPath(groupPath);
  const to = splitPath(toParentPath);
  if (to.length >= from.length && from.every((n, i) => to[i] === n)) throw new Error('Cannot move a folder into itself.');
  const target = getGroup(data, to);
  const { parent, index } = parentOf(data, from);
  if (target === parent) return parent.groups[index];
  const g = parent.groups[index];
  if (target.groups.some((x) => x.name === g.name)) throw new Error(`Folder "${g.name}" already exists there.`);
  parent.groups.splice(index, 1);
  target.groups.push(g);
  return g;
}

function movePins(data, fromPath, toPath, entries, same = sameDefault) {
  const g = getGroup(data, fromPath);
  const moving = g.pins.filter((x) => entries.some((e) => same(x, e)));
  const dates = removePins(data, fromPath, moving, same);
  return addPins(data, toPath, moving, same, dates);
}

// Every group path, depth first: ['Docs', 'Docs/API', ...]
function groupPaths(data) {
  const out = [];
  const walk = (node, prefix) => {
    for (const g of node.groups) {
      const p = prefix ? `${prefix}/${g.name}` : g.name;
      out.push(p);
      walk(g, p);
    }
  };
  walk(data, '');
  return out;
}

// --- sorting ---------------------------------------------------------------
// mode: 'manual' (stored order) | 'name' | 'added' (newest pinned first) | 'modified' (newest file first).
// mtimeOf(entry) -> number (ms) is needed for 'modified'. A folder's date is its newest date inside
// (for 'added': its own creation too), so the folder you worked in last comes first.
const SORT_MODES = ['manual', 'name', 'added', 'modified'];

function newest(node, mode, mtimeOf) {
  let best = mode === 'added' && node.created ? Date.parse(node.created) || 0 : 0;
  for (const p of node.pins) {
    const t = mode === 'added' ? Date.parse(node.added[p] || '') || 0 : (mtimeOf && mtimeOf(p)) || 0;
    if (t > best) best = t;
  }
  for (const g of node.groups) best = Math.max(best, newest(g, mode, mtimeOf));
  return best;
}

const baseName = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p;
const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

function sortNode(node, mode = 'manual', mtimeOf) {
  const groups = node.groups.slice();
  const pins = node.pins.slice();
  if (mode === 'name') {
    groups.sort((a, b) => byName(a.name, b.name));
    pins.sort((a, b) => byName(baseName(a), baseName(b)));
  } else if (mode === 'added' || mode === 'modified') {
    const pinTime = (p) => (mode === 'added' ? Date.parse(node.added[p] || '') || 0 : (mtimeOf && mtimeOf(p)) || 0);
    groups.sort((a, b) => newest(b, mode, mtimeOf) - newest(a, mode, mtimeOf)); // stable: ties keep stored order
    pins.sort((a, b) => pinTime(b) - pinTime(a));
  }
  return { groups, pins };
}

// --- date folders (virtual, computed, never stored) --------------------------
// Every pin of every folder, grouped by when it was pinned (local time).
// Returns the non-empty buckets in order: [{ name, pins: [{ entry, group, added }] }], newest first.
// Pins without a date (pinned before 0.2.0) go to "Older".
const DATE_BUCKETS = ['Today', 'Yesterday', 'This week', 'This month', 'Older'];

function dateBuckets(data, nowMs = Date.now()) {
  const day = 86400000;
  const today = new Date(nowMs).setHours(0, 0, 0, 0);
  const limits = [today, today - day, today - 6 * day, today - 29 * day]; // Today .. This month
  const buckets = DATE_BUCKETS.map((name) => ({ name, pins: [] }));
  const walk = (node, groupPath) => {
    for (const entry of node.pins) {
      const added = Date.parse(node.added[entry] || '') || 0;
      const i = limits.findIndex((l) => added >= l);
      buckets[i < 0 ? 4 : i].pins.push({ entry, group: groupPath, added });
    }
    for (const g of node.groups) walk(g, groupPath ? `${groupPath}/${g.name}` : g.name);
  };
  walk(data, '');
  for (const b of buckets) b.pins.sort((a, b2) => b2.added - a.added);
  return buckets.filter((b) => b.pins.length);
}

// The built-in starter folders (the extension's pinFiles.defaultFolders setting overrides them).
const DEFAULT_FOLDERS = ['Docs', 'Code', 'Config', 'Notes'];

// Creates the given folder paths ("Docs", "Docs/API") that are missing. Returns how many were created.
function addDefaultFolders(data, paths = DEFAULT_FOLDERS) {
  const before = groupPaths(data).length;
  for (const p of paths) if (splitPath(p).length) ensureGroup(data, p);
  return groupPaths(data).length - before;
}

// What to write to disk: no empty "added" maps, and flat ({ pins }) until a folder exists.
function serialize(data) {
  const node = (n) => ({
    pins: n.pins,
    ...(Object.keys(n.added || {}).length ? { added: n.added } : {}),
    ...(n.groups.length ? { groups: n.groups.map((g) => ({ name: g.name, ...(g.created ? { created: g.created } : {}), ...node(g) })) } : {}),
  });
  return node(data);
}

function countPins(node) {
  return node.pins.length + node.groups.reduce((n, g) => n + countPins(g), 0);
}

function toText(data) {
  const lines = [];
  const walk = (node, depth) => {
    const pad = '  '.repeat(depth);
    for (const g of node.groups) {
      lines.push(`${pad}${g.name}/`);
      walk(g, depth + 1);
    }
    for (const p of node.pins) lines.push(`${pad}${p}`);
  };
  walk(data, 0);
  return lines.join('\n');
}

module.exports = {
  normalize,
  splitPath,
  findGroup,
  getGroup,
  ensureGroup,
  addPins,
  removePins,
  addGroup,
  renameGroup,
  removeGroup,
  moveGroup,
  movePins,
  groupPaths,
  countPins,
  toText,
  sortNode,
  serialize,
  SORT_MODES,
  dateBuckets,
  DATE_BUCKETS,
  DEFAULT_FOLDERS,
  addDefaultFolders,
};
