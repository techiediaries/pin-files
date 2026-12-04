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
    description: 'List the folders and pins of the VS Code "Pinned" view as an indented tree (folders end with "/").',
    inputSchema: obj({}),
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
    description: 'Move pins and/or folders to another Pinned-view folder ("" = top level, created if missing).',
    inputSchema: obj(
      {
        from: { type: 'string', description: 'Folder the pins are in now ("" = top level).' },
        paths: pathsProp,
        groups: { type: 'array', items: { type: 'string' }, description: 'Folder paths to move.' },
        to: { type: 'string', description: 'Destination folder ("" = top level).' },
      },
      ['to']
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
  const out = data.groups.length ? data : { pins: data.pins }; // stay flat until a folder exists
  fs.writeFileSync(path.join(root, FILE), JSON.stringify(out, null, 2) + '\n');
}

// Same normalisation as the extension: workspace-relative with '/', else absolute.
function toEntry(root, p) {
  const abs = path.resolve(root, p);
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return abs;
  return rel.split(path.sep).join('/');
}

const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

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
    model.ensureGroup(data, args.to);
    for (const g of (args.groups || []).slice().sort((a, b) => b.length - a.length)) model.moveGroup(data, g, args.to);
    if (entries.length) model.movePins(data, args.from || '', args.to, entries, same);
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
