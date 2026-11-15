#!/usr/bin/env node
// Minimal stdio MCP server (no dependencies) that edits <workspace>/.vscode/pinned.json,
// the file the Pin Files extension watches.
const fs = require('fs');
const path = require('path');
const readline = require('readline');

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

const TOOLS = [
  {
    name: 'pin',
    description: 'Pin files or folders to the "Pinned" view in the VS Code Explorer.',
    inputSchema: { type: 'object', properties: { paths: pathsProp, workspace: workspaceProp }, required: ['paths'] },
  },
  {
    name: 'unpin',
    description: 'Remove files or folders from the VS Code "Pinned" view.',
    inputSchema: { type: 'object', properties: { paths: pathsProp, workspace: workspaceProp }, required: ['paths'] },
  },
  {
    name: 'list_pinned',
    description: 'List the files and folders currently in the VS Code "Pinned" view.',
    inputSchema: { type: 'object', properties: { workspace: workspaceProp } },
  },
  {
    name: 'clear_pinned',
    description: 'Remove everything from the VS Code "Pinned" view.',
    inputSchema: { type: 'object', properties: { workspace: workspaceProp } },
  },
];

function rootOf(args) {
  return path.resolve(args.workspace || process.env.CLAUDE_PROJECT_DIR || process.cwd());
}

function read(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, FILE), 'utf8')).pins || [];
  } catch {
    return [];
  }
}

function write(root, pins) {
  fs.mkdirSync(path.join(root, '.vscode'), { recursive: true });
  fs.writeFileSync(path.join(root, FILE), JSON.stringify({ pins }, null, 2) + '\n');
}

// Same normalisation as the extension: workspace-relative with '/', else absolute.
function toEntry(root, p) {
  const abs = path.resolve(root, p);
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return abs;
  return rel.split(path.sep).join('/');
}

const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

function callTool(name, args = {}) {
  const root = rootOf(args);
  let pins = read(root);
  if (name === 'pin') {
    const missing = [];
    for (const p of args.paths || []) {
      const entry = toEntry(root, p);
      if (!fs.existsSync(path.resolve(root, entry))) missing.push(p);
      if (!pins.some((x) => same(x, entry))) pins.push(entry);
    }
    write(root, pins);
    const warn = missing.length ? `\nWarning: not found: ${missing.join(', ')}` : '';
    return `Pinned. Now pinned (${pins.length}):\n${pins.join('\n')}${warn}`;
  }
  if (name === 'unpin') {
    const drop = (args.paths || []).map((p) => toEntry(root, p));
    pins = pins.filter((x) => !drop.some((d) => same(x, d)));
    write(root, pins);
    return `Unpinned. Now pinned (${pins.length}):\n${pins.join('\n')}`;
  }
  if (name === 'list_pinned') return pins.length ? pins.join('\n') : 'Nothing pinned.';
  if (name === 'clear_pinned') {
    write(root, []);
    return 'All pins removed.';
  }
  throw new Error(`Unknown tool: ${name}`);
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
