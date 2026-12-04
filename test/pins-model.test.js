const test = require('node:test');
const assert = require('node:assert');
const m = require('../pins-model');

const eq = (a, b) => a === b;

test('normalize keeps old flat files and drops junk', () => {
  assert.deepStrictEqual(m.normalize({ pins: ['a', 3] }), { pins: ['a'], groups: [] });
  assert.deepStrictEqual(m.normalize(null), { pins: [], groups: [] });
  const d = m.normalize({ groups: [{ name: 'A', groups: [{ name: 'B', pins: ['x'] }, { name: '' }] }] });
  assert.deepStrictEqual(d.groups[0].groups, [{ name: 'B', pins: ['x'], groups: [] }]);
});

test('addPins creates nested folders and skips duplicates', () => {
  const d = m.normalize({});
  m.addPins(d, 'Docs/API', ['a.md', 'b.md'], eq);
  m.addPins(d, 'Docs/API', ['a.md'], eq);
  m.addPins(d, '', ['root.md'], eq);
  assert.deepStrictEqual(m.findGroup(d, 'Docs/API').pins, ['a.md', 'b.md']);
  assert.deepStrictEqual(d.pins, ['root.md']);
  assert.deepStrictEqual(m.groupPaths(d), ['Docs', 'Docs/API']);
  assert.strictEqual(m.countPins(d), 3);
});

test('same file can live in two folders; unpin removes only one', () => {
  const d = m.normalize({});
  m.addPins(d, 'A', ['f'], eq);
  m.addPins(d, 'B', ['f'], eq);
  m.removePins(d, 'A', ['f'], eq);
  assert.deepStrictEqual(m.findGroup(d, 'A').pins, []);
  assert.deepStrictEqual(m.findGroup(d, 'B').pins, ['f']);
});

test('addGroup / renameGroup refuse duplicates and slashes', () => {
  const d = m.normalize({});
  m.addGroup(d, '', 'A');
  m.addGroup(d, '', 'B');
  assert.throws(() => m.addGroup(d, '', 'A'), /already exists/);
  assert.throws(() => m.addGroup(d, '', 'x/y'), /cannot contain/);
  assert.throws(() => m.renameGroup(d, 'B', 'A'), /already exists/);
  m.renameGroup(d, 'B', 'C');
  assert.deepStrictEqual(m.groupPaths(d), ['A', 'C']);
  assert.throws(() => m.addGroup(d, 'Nope', 'X'), /No folder/);
});

test('moveGroup moves a subtree and refuses moving into itself', () => {
  const d = m.normalize({});
  m.addPins(d, 'A/A1', ['x'], eq);
  m.addGroup(d, '', 'B');
  assert.throws(() => m.moveGroup(d, 'A', 'A/A1'), /into itself/);
  m.moveGroup(d, 'A', 'B');
  assert.deepStrictEqual(m.groupPaths(d), ['B', 'B/A', 'B/A/A1']);
  m.moveGroup(d, 'B/A', '');
  assert.deepStrictEqual(m.groupPaths(d), ['B', 'A', 'A/A1']);
});

test('movePins and removeGroup', () => {
  const d = m.normalize({ pins: ['p'] });
  m.movePins(d, '', 'X/Y', ['p'], eq);
  assert.deepStrictEqual(d.pins, []);
  assert.deepStrictEqual(m.findGroup(d, 'X/Y').pins, ['p']);
  m.removeGroup(d, 'X');
  assert.deepStrictEqual(d.groups, []);
});

test('toText shows the tree', () => {
  const d = m.normalize({ pins: ['r'] });
  m.addPins(d, 'A/B', ['x'], eq);
  assert.strictEqual(m.toText(d), 'A/\n  B/\n    x\nr');
});
