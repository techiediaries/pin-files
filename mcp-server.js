#!/usr/bin/env node
// Minimal stdio MCP server (no dependencies) that edits <workspace>/.vscode/pinned.json,
// the file the Pin Files extension watches.
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const model = require('./pins-model');

const FILE = path.join('.vscode', 'pinned.json');
const VERSION = require('./package.json').version;

const workspaceProp = {
  type: 'string',
  description: 'Workspace root folder (the folder open in VS Code). Defaults to the current project directory.',
};
const pathsProp = {
  type: 'array',
  items: { type: 'string' },
  description: 'File or folder paths, absolute or relative to the workspace root.',
};
const groupProp = {
  type: 'string',
  description: 'Pinned-view folder, "/" for subfolders (e.g. "Docs/API"). Omit for the top level.',
};
const obj = (properties, required) => ({ type: 'object', properties: { ...properties, workspace: workspaceProp }, required });

const TOOLS = [
  {
    name: 'pin',
    description: 'Pin files or folders to the "Pinned" view in the VS Code Explorer, optionally inside a Pinned folder (created if missing).',
    inputSchema: obj({ paths: pathsProp, group: groupProp }, ['paths']),
  },
  {
    name: 'unpin',
    description: 'Remove files or folders from the VS Code "Pinned" view: from the given Pinned folder, or from the top level when group is omitted. Set everywhere=true to remove them from every folder.',
    inputSchema: obj({ paths: pathsProp, group: groupProp, everywhere: { type: 'boolean' } }, ['paths']),
  },
  {
    name: 'list_pinned',
    description:
      'List the folders and pins of the VS Code "Pinned" view. format "tree" (default): an indented tree, folders end with "/". ' +
      'format "json": every pin with its folder, pinned and modified dates, kind (file/folder/missing), extension, project name ' +
      '(first folder of its path) and a guessed type from the name — use it to decide where pins belong, then call move with moves[].',
    inputSchema: obj({ format: { type: 'string', enum: ['tree', 'json'] } }),
  },
  {
    name: 'clear_pinned',
    description: 'Remove every pin and folder from the VS Code "Pinned" view.',
    inputSchema: obj({}),
  },
  {
    name: 'create_group',
    description: 'Create a folder in the Pinned view. Parents are created too ("Docs/API").',
    inputSchema: obj({ group: groupProp }, ['group']),
  },
  {
    name: 'rename_group',
    description: 'Rename a Pinned-view folder (the last part of its path).',
    inputSchema: obj({ group: groupProp, name: { type: 'string', description: 'New name, without "/".' } }, ['group', 'name']),
  },
  {
    name: 'delete_group',
    description: 'Delete a Pinned-view folder with its subfolders and pins. Files on disk are not touched.',
    inputSchema: obj({ group: groupProp }, ['group']),
  },
  {
    name: 'move',
    description:
      'Move pins and/or folders to another Pinned-view folder ("" = top level; destinations are created if missing). ' +
      'Either from/paths/groups/to for one destination, or moves[] to send many pins to different folders in one call.',
    inputSchema: obj({
      from: { type: 'string', description: 'Folder the pins are in now ("" = top level).' },
      paths: pathsProp,
      groups: { type: 'array', items: { type: 'string' }, description: 'Folder paths to move.' },
      to: { type: 'string', description: 'Destination folder ("" = top level).' },
      moves: {
        type: 'array',
        description: 'Batch: [{ path, from, to }] — path as list_pinned gives it, from = its current folder ("" = top level).',
        items: {
          type: 'object',
          properties: { path: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } },
          required: ['path', 'to'],
        },
      },
    }),
  },
  {
    name: 'organize',
    description:
      'Sort pins into Pinned-view folders automatically, from names and dates only (file contents are never read). ' +
      'by "date": folders like 2026-12 from the date pinned (or the file date when unknown). ' +
      'by "type": the kind of file guessed from its name and extension (Docs, Code, Config, Tests, Media, Data, Games, Apps, Tools, Websites; else Other). ' +
      'by "project": the type of the project guessed from the project name (first folder of the path, or the pinned folder itself); ' +
      'falls back to the file name, else Projects. Only top-level (unfiled) pins move unless scope is "all". ' +
      'Use dry_run to preview. For finer judgement, use list_pinned format json and move moves[] instead.',
    inputSchema: obj(
      {
        by: { type: 'string', enum: ['date', 'type', 'project'] },
        granularity: { type: 'string', enum: ['day', 'week', 'month', 'year'], description: 'For by "date". Default month.' },
        date_source: { type: 'string', enum: ['pinned', 'modified'], description: 'For by "date". Default pinned (falls back to modified).' },
        into: { type: 'string', description: 'Parent folder for the new folders, e.g. "By date". Default: top level.' },
        scope: { type: 'string', enum: ['unfiled', 'all'], description: 'unfiled (default): only top-level pins. all: every pin, even in your folders.' },
        rules: {
          type: 'object',
          additionalProperties: { type: 'array', items: { type: 'string' } },
          description: 'Extra rules checked first: { "Folder": ["keyword", ".ext"] }, e.g. { "Islamic": ["quran", "doua"] }.',
        },
        remove_empty: { type: 'boolean', description: 'Delete folders left empty afterwards. Default false.' },
        dry_run: { type: 'boolean', description: 'Only show the plan. Default false.' },
      },
      ['by']
    ),
  },
];

function rootOf(args) {
  return path.resolve(args.workspace || process.env.CLAUDE_PROJECT_DIR || process.cwd());
}

function read(root) {
  try {
    return model.normalize(JSON.parse(fs.readFileSync(path.join(root, FILE), 'utf8')));
  } catch {
    return model.normalize({});
  }
}

function write(root, data) {
  fs.mkdirSync(path.join(root, '.vscode'), { recursive: true });
  fs.writeFileSync(path.join(root, FILE), JSON.stringify(model.serialize(data), null, 2) + '\n');
}

// Same normalisation as the extension: workspace-relative with '/', else absolute.
function toEntry(root, p) {
  const abs = path.resolve(root, p);
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return abs;
  return rel.split(path.sep).join('/');
}

const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

// kind (file | folder | missing) and modification time of a pinned entry.
function info(root, entry) {
  try {
    const st = fs.statSync(path.resolve(root, entry));
    return { kind: st.isDirectory() ? 'folder' : 'file', mtime: st.mtimeMs };
  } catch {
    return { kind: 'missing', mtime: 0 };
  }
}

// The stored spelling of an entry in a folder (paths may differ in case on Windows).
function findEntry(data, group, entry) {
  const g = model.getGroup(data, group);
  const hit = g.pins.find((x) => same(x, entry));
  if (!hit) throw new Error(`"${entry}" is not pinned in ${group ? `"${group}"` : 'the top level'}.`);
  return hit;
}

// pin -> destination folder for the organize tool.
function organizer(root, args) {
  const prefix = model.splitPath(args.into).join('/');
  const under = (p) => (prefix ? `${prefix}/${p}` : p);
  if (args.by === 'date') {
    return (pin) => {
      const mtime = info(root, pin.entry).mtime;
      const ms = args.date_source === 'modified' ? mtime : pin.added || mtime;
      return under(model.dateFolder(ms, args.granularity || 'month'));
    };
  }
  if (args.by === 'type') {
    return (pin) => under(model.classifyName(pin.entry, info(root, pin.entry).kind === 'folder', args.rules) || 'Other');
  }
  if (args.by === 'project') {
    return (pin) => {
      const isDir = info(root, pin.entry).kind === 'folder';
      const project = model.projectOf(pin.entry, isDir);
      const kind =
        (project && model.classifyName(project, true, args.rules)) || model.classifyName(pin.entry, isDir, args.rules);
      return under(kind || 'Projects');
    };
  }
  throw new Error('organize: "by" must be date, type or project.');
}

const tree = (data) => {
  const text = model.toText(data);
  return text ? `Now pinned (${model.countPins(data)}):\n${text}` : 'Nothing pinned.';
};

function callTool(name, args = {}) {
  const root = rootOf(args);
  const data = read(root);
  const entries = (args.paths || []).map((p) => toEntry(root, p));
  let note = '';
  if (name === 'pin') {
    const missing = (args.paths || []).filter((p, i) => !fs.existsSync(path.resolve(root, entries[i])));
    model.addPins(data, args.group, entries, same);
    if (missing.length) note = `\nWarning: not found: ${missing.join(', ')}`;
  } else if (name === 'unpin') {
    const groups = args.everywhere ? ['', ...model.groupPaths(data)] : [args.group || ''];
    for (const g of groups) model.removePins(data, g, entries, same);
  } else if (name === 'list_pinned') {
    if (args.format === 'json') {
      const pins = model.allPins(data).map((p) => {
        const i = info(root, p.entry);
        return {
          path: p.entry,
          folder: p.group,
          kind: i.kind,
          name: path.basename(p.entry),
          ext: i.kind === 'file' ? model.nameParts(p.entry).ext : '',
          project: model.projectOf(p.entry, i.kind === 'folder'),
          guessed_type: model.classifyName(p.entry, i.kind === 'folder') || null,
          project_type: (() => {
            const pr = model.projectOf(p.entry, i.kind === 'folder');
            return (pr && model.classifyName(pr, true)) || null;
          })(),
          pinned: p.added ? new Date(p.added).toISOString() : null,
          modified: i.mtime ? new Date(i.mtime).toISOString() : null,
        };
      });
      return JSON.stringify({ workspace: root, folders: model.groupPaths(data), pins }, null, 2);
    }
    return model.toText(data) || 'Nothing pinned.';
  } else if (name === 'clear_pinned') {
    write(root, model.normalize({}));
    return 'All pins and folders removed.';
  } else if (name === 'create_group') {
    model.ensureGroup(data, args.group);
  } else if (name === 'rename_group') {
    model.renameGroup(data, args.group, args.name);
  } else if (name === 'delete_group') {
    model.removeGroup(data, args.group);
  } else if (name === 'move') {
    if (Array.isArray(args.moves) && args.moves.length) {
      model.applyMoves(
        data,
        args.moves.map((m) => ({ entry: findEntry(data, m.from || '', toEntry(root, m.path)), from: m.from || '', to: m.to || '' })),
        same
      );
    }
    if (args.to !== undefined) {
      model.ensureGroup(data, args.to);
      for (const g of (args.groups || []).slice().sort((a, b) => b.length - a.length)) model.moveGroup(data, g, args.to);
      if (entries.length) model.movePins(data, args.from || '', args.to, entries, same);
    } else if (!(args.moves && args.moves.length)) {
      throw new Error('Give "to" (with paths/groups) or "moves".');
    }
  } else if (name === 'organize') {
    const target = organizer(root, args);
    const moves = model.planMoves(data, target, args.scope === 'all' ? 'all' : 'unfiled');
    const plan = moves.map((m) => `${m.entry}: ${m.from || '(top level)'} -> ${m.to}`).join('\n');
    if (args.dry_run) return moves.length ? `Plan (${moves.length} moves, nothing changed):\n${plan}` : 'Nothing to move.';
    model.applyMoves(data, moves, same);
    const removed = args.remove_empty ? model.removeEmptyGroups(data) : [];
    if (removed.length) note = `\nRemoved empty folders: ${removed.join(', ')}`;
    note = `\nMoved ${moves.length}:\n${plan || '(nothing to move)'}${note}`;
  } else {
    throw new Error(`Unknown tool: ${name}`);
  }
  write(root, data);
  return `Done. ${tree(data)}${note}`;
}

function handle(msg) {
  const { id, method, params = {} } = msg;
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: params.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'pin-files', version: VERSION },
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS };
    case 'tools/call':
      try {
        return { content: [{ type: 'text', text: callTool(params.name, params.arguments) }] };
      } catch (e) {
        return { content: [{ type: 'text', text: String(e.message || e) }], isError: true };
      }
    default:
      if (id !== undefined) throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
  }
}

const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  }
  try {
    const result = handle(msg);
    if (msg.id !== undefined && result !== undefined) send({ jsonrpc: '2.0', id: msg.id, result });
  } catch (e) {
    send({ jsonrpc: '2.0', id: msg.id, error: { code: e.code || -32603, message: e.message } });
  }
});
