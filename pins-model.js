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

// --- organizing (names only: never reads file contents) ----------------------
// Built-in kinds, checked in this order. `words` match name tokens ("tile-cutter" -> tile, cutter);
// a word of 4+ letters also matches inside a token ("chesswar" contains "chess"). `ext` = file extensions.
const TYPE_RULES = [
  { folder: 'Tests', words: ['test', 'tests', 'spec', 'specs', 'e2e', '__tests__', 'playwright', 'vitest', 'jest'] },
  { folder: 'Games', words: ['game', 'games', 'quest', 'chess', 'rpg', 'puzzle', 'platformer', 'scroller', 'arcade', 'battle', 'hero', 'war', 'card', 'cards', 'swipe', 'level', 'levels'] },
  { folder: 'Websites', words: ['site', 'website', 'blog', 'landing', 'portfolio', 'www', 'web', 'homepage'] },
  { folder: 'Tools', words: ['tool', 'tools', 'cli', 'script', 'scripts', 'util', 'utils', 'kit', 'generator', 'cutter', 'converter', 'extension', 'plugin', 'keyboard', 'bot', 'mcp', 'sdk', 'framework'] },
  { folder: 'Apps', words: ['app', 'apps', 'pwa', 'mobile', 'android', 'ios', 'dashboard', 'pos', 'editor', 'studio', 'desktop', 'admin', 'reader', 'tracker', 'manager'] },
  { folder: 'Docs', words: ['doc', 'docs', 'readme', 'guide', 'notes', 'note', 'book', 'books', 'tutorial', 'series', 'article', 'articles', 'prd', 'plan', 'todo', 'changelog', 'report', 'reports', 'story', 'stories'],
    ext: ['md', 'mdx', 'txt', 'pdf', 'doc', 'docx', 'rst', 'odt', 'rtf', 'epub'] },
  { folder: 'Data', words: ['data', 'dataset', 'datasets', 'db', 'database', 'seed', 'seeds', 'export', 'exports', 'backup', 'backups', 'dump'],
    ext: ['csv', 'tsv', 'db', 'sqlite', 'sqlite3', 'sql', 'xlsx', 'xls', 'parquet', 'ndjson', 'jsonl'] },
  { folder: 'Media', words: ['asset', 'assets', 'image', 'images', 'img', 'media', 'icon', 'icons', 'font', 'fonts', 'audio', 'video', 'videos', 'sprites', 'art'],
    ext: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp', 'mp3', 'wav', 'ogg', 'mp4', 'mov', 'webm', 'mkv', 'ttf', 'otf', 'woff', 'woff2', 'psd', 'fig', 'blend'] },
  { folder: 'Config', words: ['config', 'configs', 'settings', 'setup', 'env', 'dockerfile', 'makefile', 'gitignore', 'tsconfig', 'eslintrc', 'prettierrc', 'editorconfig'],
    ext: ['json', 'yml', 'yaml', 'toml', 'ini', 'env', 'xml', 'lock', 'cfg', 'conf', 'properties', 'plist'] },
  { folder: 'Code', words: ['src', 'lib', 'libs', 'api', 'server', 'client', 'core', 'packages', 'components'],
    ext: ['js', 'mjs', 'cjs', 'ts', 'jsx', 'tsx', 'py', 'rs', 'go', 'java', 'cs', 'cpp', 'cc', 'c', 'h', 'hpp', 'php', 'rb', 'swift', 'kt', 'dart', 'lua', 'vue', 'svelte', 'html', 'htm', 'css', 'scss', 'sass', 'less', 'sh', 'bash', 'ps1', 'bat', 'njk', 'ejs', 'hbs'] },
];

// "Tile-Cutter_v2.config.json" -> ext "json", tokens [tile, cutter, v, 2, config]
function nameParts(entry) {
  const base = baseName(entry);
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : base.startsWith('.') ? base.slice(1).toLowerCase() : '';
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const tokens = stem
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+|(?<=[A-Za-z])(?=\d)|(?<=\d)(?=[A-Za-z])/)
    .map((t) => t.toLowerCase())
    .filter(Boolean);
  return { base, ext, tokens, stem: stem.toLowerCase() };
}

const wordHit = (tokens, stem, words) =>
  words.some((w) => tokens.includes(w) || stem === w || (w.length >= 4 && tokens.some((t) => t.includes(w))));

// custom: { "Folder": ["keyword", ".ext"] } — checked before the built-in rules.
function compileRules(custom) {
  const own = Object.entries(custom || {}).map(([folder, list]) => ({
    folder,
    words: (list || []).filter((x) => !String(x).startsWith('.')).map((x) => String(x).toLowerCase()),
    ext: (list || []).filter((x) => String(x).startsWith('.')).map((x) => String(x).slice(1).toLowerCase()),
  }));
  return [...own, ...TYPE_RULES];
}

// The kind folder for a name. Files: test/config names first, then extension, then words.
// Folders (projects): words only. Returns undefined when nothing matches.
function classifyName(entry, isDir, custom) {
  const rules = compileRules(custom);
  const { base, ext, tokens, stem } = nameParts(entry);
  const own = rules.slice(0, rules.length - TYPE_RULES.length);
  for (const r of own) if ((!isDir && r.ext.includes(ext)) || wordHit(tokens, stem, r.words)) return r.folder;
  if (!isDir) {
    if (/\.(test|spec)\.[a-z0-9]+$/i.test(base)) return 'Tests';
    if (/(^|\.)(config|rc)\.[a-z0-9]+$/i.test(base) || /^\.(env|git|npm|editor|prettier|eslint)/i.test(base)) return 'Config';
    if (/^(dockerfile|makefile|procfile)$/i.test(base)) return 'Config';
    for (const r of TYPE_RULES) if (r.ext && r.ext.includes(ext)) return r.folder;
  }
  for (const r of TYPE_RULES) if (wordHit(tokens, stem, r.words)) return r.folder;
  return undefined;
}

// The project an entry belongs to: the first folder of a workspace-relative path, or the pinned folder itself.
function projectOf(entry, isDir) {
  const parts = entry.split(/[\\/]/).filter(Boolean);
  if (/^[a-z]:$/i.test(parts[0] || '') || entry.startsWith('/') || entry.startsWith('\\')) {
    // Absolute (outside the workspace): the folder itself, or the file's parent folder.
    return isDir ? parts[parts.length - 1] : parts[parts.length - 2] || '';
  }
  return parts.length > 1 || isDir ? parts[0] : '';
}

// Folder name for a date. by: day | week | month | year. ms = 0 -> "No date".
function dateFolder(ms, by = 'month') {
  if (!ms) return 'No date';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  if (by === 'year') return String(d.getFullYear());
  if (by === 'day') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (by === 'week') {
    // ISO week: the Thursday of this week decides the year.
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
    const jan4 = new Date(t.getFullYear(), 0, 4);
    const week = 1 + Math.round(((t - jan4) / 86400000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
    return `${t.getFullYear()}-W${pad(week)}`;
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

// Every pin as { entry, group, added (ms) }. scope 'unfiled' = top-level pins only; 'all' = every folder.
function allPins(data, scope = 'all') {
  const out = [];
  const walk = (node, groupPath) => {
    for (const entry of node.pins) out.push({ entry, group: groupPath, added: Date.parse(node.added[entry] || '') || 0 });
    if (scope === 'all') for (const g of node.groups) walk(g, groupPath ? `${groupPath}/${g.name}` : g.name);
  };
  walk(data, '');
  return out;
}

// targetOf(pin) -> folder path, or undefined to leave the pin where it is.
// Returns the moves [{ entry, from, to }] that actually change something.
function planMoves(data, targetOf, scope = 'unfiled') {
  const moves = [];
  for (const pin of allPins(data, scope)) {
    const to = targetOf(pin);
    if (to === undefined) continue;
    const norm = splitPath(to).join('/');
    if (norm !== pin.group) moves.push({ entry: pin.entry, from: pin.group, to: norm });
  }
  return moves;
}

function applyMoves(data, moves, same = sameDefault) {
  for (const m of moves) {
    if (!findGroup(data, m.from || '')) throw new Error(`No folder "${m.from}".`);
    movePins(data, m.from || '', m.to || '', [m.entry], same);
  }
  return moves.length;
}

// Deletes folders with no pins and no non-empty subfolders. Returns their paths.
function removeEmptyGroups(data) {
  const removed = [];
  const walk = (node, prefix) => {
    node.groups = node.groups.filter((g) => {
      const p = prefix ? `${prefix}/${g.name}` : g.name;
      walk(g, p);
      if (g.pins.length || g.groups.length) return true;
      removed.push(p);
      return false;
    });
  };
  walk(data, '');
  return removed;
}

// --- search -------------------------------------------------------------------
// A pin matches when every word of the query appears (any case) in "<folder path> <pin path>",
// so "docs readme" finds README.md inside the Docs folder. Returns a pruned copy of the data:
// only matching pins, and only the folders that still hold one. Empty query = everything.
function filterData(data, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (text) => words.every((w) => text.toLowerCase().includes(w));
  const walk = (node, groupPath) => {
    const pins = node.pins.filter((p) => hit(`${groupPath} ${p}`));
    const added = {};
    for (const p of pins) if (node.added[p]) added[p] = node.added[p];
    const groups = node.groups
      .map((g) => ({ name: g.name, ...(g.created ? { created: g.created } : {}), ...walk(g, groupPath ? `${groupPath}/${g.name}` : g.name) }))
      .filter((g) => g.pins.length || g.groups.length);
    return { pins, added, groups };
  };
  return words.length ? walk(data, '') : data;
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
  TYPE_RULES,
  nameParts,
  classifyName,
  projectOf,
  dateFolder,
  allPins,
  planMoves,
  applyMoves,
  removeEmptyGroups,
  filterData,
};
