import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '../src/answer.js';
import { backupOf, readBackup } from '../src/backup.js';
import { exampleKitchen, plainMenu } from '../src/examples.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { freeName, inHerTools, movableTo, movedTo, stays, toolNameProblem, usersOf, withTool } from '../src/tools.js';
import { breaksAreEven, dayProblem, hoursToKeep, isEven, lostDays, weekText, withHours, workMinutes } from '../src/week.js';
import { MON8, WED16, at, order, problemsOf } from './helpers.js';

const { settings, tools, menus } = exampleKitchen();
const [oven] = tools;
const small = { id: 'small', kind: 'oven', name: 'Oven kecil', trays: 1, count: 1 };
const steamer = { id: 'steamer', kind: 'steamer', name: 'Kukusan', trays: 1, count: 1 };
const { week } = settings;
const shut = { ...week[0], open: false };
const ask = (changes, what, pickup = WED16) => {
  const where = openKitchen({ settings, tools, menus, ...changes });
  const asked = order(what, pickup);
  const got = answer(where, { orders: [], now: MON8 }, asked);
  if (got.say !== 'no') assert.deepEqual(problemsOf(where, [{ ...asked, slack: got.say === 'fits' ? 1.15 : 1 }], got.plan, MON8), []);
  return got;
};

test('a tool has a name, and no other tool has it', () => {
  assert.equal(toolNameProblem('  ', tools), 'empty');
  assert.equal(toolNameProblem(' OVEN ', tools), 'taken');
  assert.equal(toolNameProblem('Oven', tools, 'oven'), null);
  assert.equal(freeName('Kukusan', tools), 'Kukusan');
  assert.equal(freeName('Oven', tools), 'Oven kedua');
  assert.equal(freeName('Oven', [oven, { ...small, name: 'oven kedua' }, { ...small, name: 'Oven ketiga' }]), 'Oven 4');
});

test('one more of the same oven: 24 brownies are tight, as in the golden numbers', () => {
  assert.equal(ask({}, [['brownies', 24]]).say, 'no');
  assert.equal(ask({ tools: withTool(tools, { ...oven, count: 2 }) }, [['brownies', 24]]).say, 'tight');
});

test('another oven helps once a menu is moved to it, and the plan holds', () => {
  const both = withTool(tools, { ...small, trays: 2 });
  const what = [['brownies', 14], ['birthday-cake', 4]];
  assert.equal(ask({ tools: both }, what).say, ask({}, what).say); // nothing moved, nothing gained
  const moved = movedTo('small', ['birthday-cake'], menus);
  assert.deepEqual(usersOf('small', moved).map(({ id }) => id), ['birthday-cake']);
  const got = ask({ tools: both, menus: moved }, what);
  assert.deepEqual(got.numbers.tools.map(({ toolId }) => toolId).sort(), ['oven', 'small']);
  assert.equal(moved.find(({ id }) => id === 'birthday-cake').isExample, true);
});

test('only menus of the same kind of tool can be moved; a package has none', () => {
  const data = { tools: [oven, small, steamer], menus: [...menus, { ...plainMenu, id: 'lapis', toolId: 'steamer' }] };
  assert.deepEqual(movableTo(small, data).map(({ id }) => id), ['nastar', 'kastengel', 'putri-salju', 'brownies', 'birthday-cake']);
  assert.deepEqual(movableTo(steamer, data), []);
  assert.deepEqual(movableTo(oven, data), []);
});

test('a tool in use stays, also for a hidden menu; so does the last oven', () => {
  assert.equal(stays(oven, { tools, menus }), 'used');
  assert.equal(stays(oven, { tools, menus: menus.map((menu) => ({ ...menu, hidden: true })) }), 'used');
  const none = menus.filter((menu) => menu.kind !== 'package' && !menu.toolId);
  assert.equal(stays(oven, { tools: [oven, steamer], menus: none }), 'last');
  assert.equal(stays(oven, { tools: [oven, small], menus: none }), null);
  assert.equal(stays(steamer, { tools: [oven, steamer], menus }), null);
});

test('a menu from an example starts in an oven that is there', () => {
  assert.equal(inHerTools(menus[0], tools), menus[0]);
  assert.equal(inHerTools(menus[0], [steamer, small]).toolId, 'small');
  assert.equal(inHerTools(menus.find(({ id }) => id === 'risol'), [small]).toolId, null);
});

test('the week in words', () => {
  assert.equal(weekText(week), 'Tiap hari 08.00-17.00');
  const short = withHours(withHours(week, [5], { end: 720 }), [6], { open: false });
  assert.equal(weekText(short), 'Sen-Jum 08.00-17.00, Sab 08.00-12.00, Min libur');
  assert.equal(weekText(withHours(week, [2], { open: false })), 'Sen-Sel 08.00-17.00, Rab libur, Kam-Min 08.00-17.00');
});

test('even: the days she works are alike; a day off does not count, a break does', () => {
  assert.equal(isEven(withHours(week, [6], { open: false, end: 600 })), true);
  assert.equal(isEven(withHours(week, [5], { end: 720 })), false);
  const friday = withHours(week, [4], { breakStart: 690 });
  assert.deepEqual([isEven(friday), breaksAreEven(friday)], [false, false]);
  assert.equal(isEven(week.map(() => shut)), true);
});

test('hours that cannot be kept', () => {
  const day = { ...week[0], rests: true };
  assert.equal(dayProblem(day, 30), null);
  assert.equal(dayProblem({ ...day, end: 480 }, 30), 'hours');
  assert.equal(dayProblem({ ...day, breakEnd: 720 }, 30), 'rest');
  assert.equal(dayProblem({ ...day, breakEnd: 720, rests: false }, 30), null);
  assert.equal(dayProblem({ ...day, end: 510 }, 30), 'nothing');
  assert.equal(dayProblem({ ...day, start: 720, end: 810 }, 30), 'nothing'); // the break takes it all
  assert.equal(dayProblem({ ...day, open: false, end: 0 }, 30), null);
});

test('no break is kept as one of no length, and gives its hour back', () => {
  const kept = hoursToKeep({ ...week[0], rests: false });
  assert.deepEqual(kept, { open: true, start: 480, end: 1020, breakStart: 720, breakEnd: 720 });
  assert.equal(workMinutes(kept, 30), 510);
  assert.equal(workMinutes(week[0], 30), 450);
  assert.equal(workMinutes(shut, 30), 0);
});

test('tidying up may not swallow a day', () => {
  const short = withHours(week, [5], { end: 600 });
  assert.deepEqual(lostDays(short, 30), []);
  assert.deepEqual(lostDays(short, 120), [5]);
});

test('hours of one day change that day alone, and leave the old week as it was', () => {
  const changed = withHours(week, [1], hoursToKeep({ ...shut, rests: true }));
  assert.equal(week[1].open, true);
  assert.deepEqual(changed.map(({ open }) => open), [true, false, true, true, true, true, true]);
  assert.deepEqual(changed[1].away, []);
  // Tuesday off: brownies for Wednesday 10.00 can be made on Tuesday only
  assert.deepEqual(ask({ settings: { ...settings, week: changed } }, [['brownies', 4]], at(2, 10)).reason, { kind: 'closed' });
});

test('what is kept comes back from a backup', () => {
  const stores = filled('example', MON8);
  const mine = { ...stores, tools: [oven, small, steamer], settings: { ...settings, week: withHours(week, [6], hoursToKeep({ ...shut, rests: false })) } };
  const { stores: found } = readBackup(JSON.stringify(backupOf(mine, MON8)));
  assert.deepEqual(found.tools, mine.tools);
  assert.deepEqual(found.settings.week, mine.settings.week);
});
