const test = require('node:test');
const assert = require('node:assert');
const m = require('../pins-model');

const eq = (a, b) => a === b;

test('normalize keeps old flat files and drops junk', () => {
  assert.deepStrictEqual(m.normalize({ pins: ['a', 3] }), { pins: ['a'], added: {}, groups: [] });
  assert.deepStrictEqual(m.normalize(null), { pins: [], added: {}, groups: [] });
  const d = m.normalize({ groups: [{ name: 'A', groups: [{ name: 'B', pins: ['x'] }, { name: '' }] }] });
  assert.deepStrictEqual(d.groups[0].groups, [{ name: 'B', pins: ['x'], added: {}, groups: [] }]);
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

test('pins and folders get dates; moving keeps the pin date; unpin drops it', () => {
  const d = m.normalize({ pins: ['old'] });
  m.addPins(d, '', ['new'], eq);
  assert.ok(!d.added.old && d.added.new);
  assert.ok(m.findGroup(d, 'X') === undefined);
  m.addPins(d, 'X', [], eq);
  assert.ok(m.findGroup(d, 'X').created);
  const date = d.added.new;
  m.movePins(d, '', 'X', ['new'], eq);
  assert.strictEqual(m.findGroup(d, 'X').added.new, date);
  assert.ok(!('new' in d.added));
  m.removePins(d, 'X', ['new'], eq);
  assert.deepStrictEqual(m.findGroup(d, 'X').added, {});
});

test('serialize stays flat without folders and keeps dates', () => {
  const d = m.normalize({ pins: ['a'], added: { a: '2026-01-01T00:00:00.000Z', ghost: 'x' } });
  assert.deepStrictEqual(m.serialize(d), { pins: ['a'], added: { a: '2026-01-01T00:00:00.000Z' } });
  assert.deepStrictEqual(m.serialize(m.normalize({ pins: ['b'] })), { pins: ['b'] });
  const back = m.normalize(m.serialize(m.normalize({ groups: [{ name: 'G', created: '2026-02-01T00:00:00.000Z', pins: [] }] })));
  assert.strictEqual(back.groups[0].created, '2026-02-01T00:00:00.000Z');
});

test('sortNode by name, date pinned and date modified', () => {
  const d = m.normalize({
    pins: ['z/b.md', 'a.md', 'old.md'],
    added: { 'z/b.md': '2026-03-01T00:00:00Z', 'a.md': '2026-01-01T00:00:00Z' },
    groups: [
      { name: 'Old', created: '2025-01-01T00:00:00Z', pins: ['in.md'], added: { 'in.md': '2026-04-01T00:00:00Z' } },
      { name: 'Beta', created: '2026-02-01T00:00:00Z', pins: [] },
    ],
  });
  const names = (r) => [r.groups.map((g) => g.name), r.pins];
  assert.deepStrictEqual(names(m.sortNode(d, 'manual')), [['Old', 'Beta'], ['z/b.md', 'a.md', 'old.md']]);
  assert.deepStrictEqual(names(m.sortNode(d, 'name')), [['Beta', 'Old'], ['a.md', 'z/b.md', 'old.md']]);
  // "Old" holds the newest pin, so it comes first; undated pins go last.
  assert.deepStrictEqual(names(m.sortNode(d, 'added')), [['Old', 'Beta'], ['z/b.md', 'a.md', 'old.md']]);
  const mt = { 'z/b.md': 1, 'a.md': 3, 'old.md': 2, 'in.md': 0 };
  assert.deepStrictEqual(names(m.sortNode(d, 'modified', (p) => mt[p])), [['Old', 'Beta'], ['a.md', 'old.md', 'z/b.md']]);
  assert.deepStrictEqual(d.pins, ['z/b.md', 'a.md', 'old.md'], 'stored order untouched');
});

test('dateBuckets sorts every pin of every folder by date pinned', () => {
  const now = new Date(2026, 11, 10, 15, 0).getTime(); // 10 Dec 2026, 15:00 local
  const at = (d, h = 12) => new Date(2026, 11, d, h).toISOString();
  const d = m.normalize({
    pins: ['today.md', 'nodate.md'],
    added: { 'today.md': at(10, 9) },
    groups: [
      {
        name: 'A',
        pins: ['yest.md', 'week.md'],
        added: { 'yest.md': at(9), 'week.md': at(5) },
        groups: [{ name: 'B', pins: ['month.md', 'old.md'], added: { 'month.md': at(1), 'old.md': '2026-01-01T00:00:00Z' } }],
      },
    ],
  });
  const r = m.dateBuckets(d, now);
  assert.deepStrictEqual(
    r.map((b) => [b.name, b.pins.map((p) => `${p.group}:${p.entry}`)]),
    [
      ['Today', [':today.md']],
      ['Yesterday', ['A:yest.md']],
      ['This week', ['A:week.md']],
      ['This month', ['A/B:month.md']],
      ['Older', ['A/B:old.md', ':nodate.md']],
    ]
  );
  assert.deepStrictEqual(m.dateBuckets(m.normalize({}), now), []);
});

test('addDefaultFolders creates only the missing ones, with subfolders', () => {
  const d = m.normalize({ groups: [{ name: 'Docs', pins: ['x'] }] });
  assert.strictEqual(m.addDefaultFolders(d), 3);
  assert.deepStrictEqual(m.groupPaths(d), ['Docs', 'Code', 'Config', 'Notes']);
  assert.deepStrictEqual(m.findGroup(d, 'Docs').pins, ['x']);
  assert.strictEqual(m.addDefaultFolders(d), 0);
  assert.strictEqual(m.addDefaultFolders(d, ['Docs/API', ' ', 'Work/Client']), 3);
  assert.ok(m.findGroup(d, 'Work/Client'));
});

test('classifyName guesses the kind from the name only', () => {
  const f = (e, dir = false, c) => m.classifyName(e, dir, c);
  assert.strictEqual(f('docs/README.md'), 'Docs');
  assert.strictEqual(f('src/app.test.js'), 'Tests');
  assert.strictEqual(f('vite.config.ts'), 'Config');
  assert.strictEqual(f('.env.local'), 'Config');
  assert.strictEqual(f('package.json'), 'Config');
  assert.strictEqual(f('logo.png'), 'Media');
  assert.strictEqual(f('sales.csv'), 'Data');
  assert.strictEqual(f('server.js'), 'Code');
  assert.strictEqual(f('chesswar', true), 'Games');
  assert.strictEqual(f('tile-cutter', true), 'Tools');
  assert.strictEqual(f('douas-app', true), 'Apps');
  assert.strictEqual(f('webtutpro-site', true), 'Websites');
  assert.strictEqual(f('agents-series', true), 'Docs');
  assert.strictEqual(f('awfaq', true), undefined);
  assert.strictEqual(f('awfaq', true, { Islamic: ['awfaq', 'quran'] }), 'Islamic');
  assert.strictEqual(f('notes.org', false, { Notes: ['.org'] }), 'Notes');
});

test('projectOf takes the first folder or the pinned folder', () => {
  assert.strictEqual(m.projectOf('chesswar/src/x.js', false), 'chesswar');
  assert.strictEqual(m.projectOf('README.md', false), '');
  assert.strictEqual(m.projectOf('awfaq', true), 'awfaq');
  assert.strictEqual(m.projectOf('C:\\Users\\pc\\Documents\\quran-proto\\index.html', false), 'quran-proto');
  assert.strictEqual(m.projectOf('C:\\Users\\pc\\Documents\\douas-app', true), 'douas-app');
});

test('dateFolder names', () => {
  const t = new Date(2026, 11, 4, 10).getTime();
  assert.strictEqual(m.dateFolder(t), '2026-12');
  assert.strictEqual(m.dateFolder(t, 'day'), '2026-12-04');
  assert.strictEqual(m.dateFolder(t, 'year'), '2026');
  assert.strictEqual(m.dateFolder(t, 'week'), '2026-W49');
  assert.strictEqual(m.dateFolder(new Date(2027, 0, 1).getTime(), 'week'), '2026-W53');
  assert.strictEqual(m.dateFolder(0), 'No date');
});

test('planMoves / applyMoves / removeEmptyGroups', () => {
  const d = m.normalize({ pins: ['a.md', 'b.js'], groups: [{ name: 'Old', pins: ['c.png'] }] });
  const kind = (p) => m.classifyName(p.entry, false);
  assert.deepStrictEqual(m.planMoves(d, kind), [
    { entry: 'a.md', from: '', to: 'Docs' },
    { entry: 'b.js', from: '', to: 'Code' },
  ]);
  const all = m.planMoves(d, (p) => `By type/${kind(p)}`, 'all');
  assert.strictEqual(all.length, 3);
  m.applyMoves(d, all, eq);
  assert.deepStrictEqual(m.groupPaths(d), ['Old', 'By type', 'By type/Docs', 'By type/Code', 'By type/Media']);
  assert.deepStrictEqual(m.removeEmptyGroups(d), ['Old']);
  assert.deepStrictEqual(m.planMoves(d, (p) => p.group, 'all'), []);
});

test('filterData keeps matching pins and the folders that hold them', () => {
  const d = m.normalize({
    pins: ['README.md', 'src/app.js'],
    added: { 'README.md': '2026-01-01T00:00:00Z' },
    groups: [
      { name: 'Docs', pins: ['guide.md', 'notes.txt'], groups: [{ name: 'API', pins: ['readme-api.md'] }] },
      { name: 'Games', pins: ['chess.js'] },
    ],
  });
  const r = m.filterData(d, 'README');
  assert.deepStrictEqual(r.pins, ['README.md']);
  assert.deepStrictEqual(r.added, { 'README.md': '2026-01-01T00:00:00Z' });
  assert.deepStrictEqual(m.groupPaths(r), ['Docs', 'Docs/API']);
  assert.deepStrictEqual(m.findGroup(r, 'Docs/API').pins, ['readme-api.md']);
  assert.deepStrictEqual(m.findGroup(r, 'Docs').pins, []);
  // Words match the folder path too, in any order.
  const r2 = m.filterData(d, 'md docs');
  assert.deepStrictEqual(m.findGroup(r2, 'Docs').pins, ['guide.md']);
  assert.deepStrictEqual(r2.pins, []);
  assert.strictEqual(m.countPins(m.filterData(d, 'nothing-here')), 0);
  assert.strictEqual(m.filterData(d, '  '), d);
  assert.strictEqual(m.countPins(d), 6, 'original untouched');
});
