// Runs in the browser. Each test loads a fresh copy of the game in a frame, with a clock
// the test moves by hand and repeatable random numbers. See run.js.
'use strict';
const KEY = 'times-table-buzzers-v2', OLD_KEY = 'times-table-buzzers-v1';
const tests = [];
const test = (name, run) => tests.push({name, run});
function check(ok, message){ if (!ok) throw new Error(message); }
function same(got, want, what){
  const g = JSON.stringify(got), w = JSON.stringify(want);
  check(g === w, `${what}: expected ${w}, got ${g}`);
}

/* ---------- driving the game ---------- */
let options, errors, clock, timers, counted, frame, win;
// Called by the game page before any of its own code runs.
window.prepare = w => {
  clock = 0; timers = new Map(); counted = [];
  let id = 0, seed = options.seed || 1;
  w.onerror = message => { errors.push(message); };
  w.performance.now = () => clock;
  w.setTimeout = (f, ms = 0) => { timers.set(++id, {f, at: clock + ms}); return id; };
  w.setInterval = (f, ms) => { timers.set(++id, {f, at: clock + ms, every: ms}); return id; };
  w.clearTimeout = w.clearInterval = i => { timers.delete(i); };
  w.Math.random = () => {   // mulberry32
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  if (options.counter !== 'missing') w.goatcounter = {count: x => {
    counted.push(x);
    if (options.counter === 'broken') throw new Error('counter is broken');
  }};
  if (options.blocked) w.Storage.prototype.getItem = w.Storage.prototype.setItem = () => { throw new Error('storage is blocked'); };
};
function pass(ms){
  const until = clock + ms;
  for (;;) {
    let next;
    for (const [id, t] of timers) if (t.at <= until && (!next || t.at < next.t.at)) next = {id, t};
    if (!next) break;
    clock = next.t.at;
    if (next.t.every) next.t.at += next.t.every; else timers.delete(next.id);
    next.t.f();
  }
  clock = until;
}
function load(opts = {}){
  options = opts;
  if (frame) frame.remove();
  frame = document.createElement('iframe');
  frame.style.cssText = 'width:900px;height:800px';
  return new Promise(done => {
    frame.onload = () => { win = frame.contentWindow; done(); };
    frame.src = '/game';
    document.body.append(frame);
  });
}
const put = (value, key = KEY) => localStorage.setItem(key, JSON.stringify(value));
const saved = () => JSON.parse(localStorage.getItem(KEY));
const $ = id => win.document.getElementById(id);
const text = id => $(id).textContent;
const click = id => $(id).click();
const showing = () => [...win.document.querySelectorAll('main')].filter(m => !m.hidden).map(m => m.id).join();
const board = () => [...$('board').children].map(b => Number(b.textContent));
const buzz = n => $('board').children[board().indexOf(n)].click();
const key = (k, more) => win.document.dispatchEvent(new win.KeyboardEvent('keydown', {key: k, cancelable: true, bubbles: true, ...more}));
const type = n => { [...String(n)].forEach(d => key(d)); key('Enter'); };
const button = (box, label) => {
  const b = [...$(box).querySelectorAll('button')].find(x => x.textContent === label || x.getAttribute('aria-label') === label);
  check(b, `no "${label}" button in ${box}`);
  return b;
};
const addPlayer = name => { $('newName').value = name; $('addForm').querySelector('button').click(); };
const names = () => [...$('playerList').querySelectorAll('b')].map(b => b.textContent);

// Works the question out from what is on screen, without using the game's own answer.
function solve(){
  const q = text('q'), n = (q.match(/\d+/g) || []).map(Number);
  if (/^\d+ × \d+ = \?$/.test(q)) return {type: 'mul', a: n[0], b: n[1], answer: n[0] * n[1]};
  if (/^\d+ × \? = \d+$/.test(q)) return {type: 'gap', a: n[0], b: n[1] / n[0], answer: n[1] / n[0]};
  if (/^\d+ ÷ \d+ = \?$/.test(q)) return {type: 'div', a: n[1], b: n[0] / n[1], answer: n[0] / n[1]};
  throw new Error('cannot read the question: ' + q);
}
const wrongOnes = () => board().filter(n => n !== solve().answer);
const right = () => { buzz(solve().answer); pass(300); };
const wrong = () => { const [x, y] = wrongOnes(); buzz(x); buzz(y); pass(2200); };
const settings = more => ({tables: [2, 5, 10], types: ['mul'], max: 12, len: 0, jumble: false, sound: false, ...more});
const player = (name, attempts = [], rounds = []) => ({name, attempts, rounds});
const attempt = (k, ok) => {
  const [a, b] = k.split('x').map(Number);
  return {k, q: `${a} × ${b} = ?`, f: `${a} × ${b} = ${a * b}`, ok, picks: ok ? [] : [a * b + 1], ms: 1000, t: 1767225600000};
};

/* ---------- saved progress ---------- */
test('starts with one unnamed player and no progress', async () => {
  await load();
  same(showing(), 'home', 'screen');
  check(!$('namePrompt').hidden, 'should offer to add names');
  click('toPlayers');
  same(names(), ['No name yet'], 'players');
});
test('answers and rounds are still there after a reload', async () => {
  put({settings: settings()});
  await load(); click('start');
  right(); wrong(); right(); click('quit');
  const before = saved();
  same(before.players[0].attempts.map(x => x.ok), [true, false, true], 'saved answers');
  same(before.players[0].rounds.map(r => [r.right, r.done, r.complete]), [[2, 3, false]], 'saved rounds');
  await load(); click('sound'); click('sound');   // saves again
  same(saved().players, before.players, 'players after reload');
  click('toStats');
  check(text('statsBody').includes('2 right out of 3 (stopped early)'), 'round missing from Progress');
});
test('the first name added keeps the progress made before it', async () => {
  put({settings: settings()});
  await load(); click('start'); right(); click('quit'); click('endHome'); click('toPlayers');
  addPlayer('  Ana   Lee ');
  same(names(), ['Ana Lee'], 'players');
  const p = saved().players;
  same([p.length, p[0].name, p[0].attempts.length, p[0].rounds.length, p[0].unnamed], [1, 'Ana Lee', 1, 1, undefined], 'saved player');
  await load();
  same(text('sumTitle'), 'How Ana Lee is doing', 'home summary');
});
test('empty and repeated names are refused', async () => {
  await load(); click('toPlayers');
  addPlayer('   '); same(text('addMsg'), 'Type a name first.', 'message');
  addPlayer('Ana'); addPlayer('ana');
  same(text('addMsg'), 'There is already a player called ana.', 'message');
  same(names(), ['Ana'], 'players');
});
test('each player keeps separate results', async () => {
  put({settings: settings(), players: [player('Ana'), player('Ben')]});
  await load(); click('start');
  same(showing(), 'who', 'screen');
  button('names', 'Ben').click(); right(); right(); click('quit'); click('endHome');
  click('start'); button('names', 'Ana').click(); wrong(); click('quit');
  same(saved().players.map(p => [p.name, p.attempts.map(x => x.ok), p.rounds.length]),
    [['Ana', [false], 1], ['Ben', [true, true], 1]], 'saved results');
});
test('deleting a player takes two taps and leaves the others alone', async () => {
  const ben = player('Ben', [attempt('2x3', true)]);
  put({settings: settings(), players: [player('Ana', [attempt('2x2', true)]), ben], last: 'Ana', featured: 'Ana'});
  await load(); click('toPlayers');
  const del = button('playerList', 'Delete Ana');
  del.click(); same(names(), ['Ana', 'Ben'], 'players after one tap');
  del.click(); same(names(), ['Ben'], 'players after two taps');
  const s = saved();
  same([s.players, s.last, s.featured], [[ben], 'Ben', 'Ben'], 'saved data');
});
test('deleting the last player leaves a fresh unnamed one', async () => {
  put({settings: settings(), players: [player('Ana', [attempt('2x2', true)])]});
  await load(); click('toPlayers');
  const del = button('playerList', 'Delete Ana'); del.click(); del.click();
  same(names(), ['No name yet'], 'players');
  same(saved().players[0].attempts, [], 'answers');
  click('playersBack'); click('start'); right();
  same(saved().players[0].attempts.length, 1, 'answers after playing');
});
test('clearing progress takes two taps and only affects that player', async () => {
  put({settings: settings(), players: [player('Ana', [attempt('2x2', true)]), player('Ben', [attempt('2x3', true)])], last: 'Ana'});
  await load(); click('toStats');
  click('wipe'); same(saved().players.map(p => p.attempts.length), [1, 1], 'answers after one tap');
  click('wipe'); same(saved().players.map(p => p.attempts.length), [0, 1], 'answers after two taps');
});
test('progress from the first version is carried over', async () => {
  put({settings: settings({tables: [7]}), attempts: [attempt('7x8', false)], rounds: []}, OLD_KEY);
  await load();
  same([...$('tables').children].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent), ['7'], 'tables');
  click('start'); right();
  const p = saved().players;
  same([p.length, p[0].unnamed, p[0].attempts.length, p[0].attempts[0].k], [1, true, 2, '7x8'], 'saved player');
});
test('named players from the older layout are carried over', async () => {
  put({players: {Ana: {attempts: [attempt('3x4', true)], rounds: [], settings: settings({tables: [3]})}, Ben: {attempts: [], rounds: []}}});
  await load(); click('sound');
  const s = saved();
  same(s.players.map(p => [p.name, p.attempts.length]), [['Ana', 1], ['Ben', 0]], 'players');
  same(s.settings.tables, [3], 'tables');
});
test('unreadable saved data does not stop the game', async () => {
  localStorage.setItem(KEY, '{broken');
  await load(); click('start'); right();
  same(saved().players[0].attempts.length, 1, 'answers');
});
test('the game works, with a warning, when storage is blocked', async () => {
  await load({blocked: true}); click('start'); right(); click('quit');
  same(text('endScore'), '1 right', 'score');
  click('endHome');
  same(text('msg'), 'This browser is not letting the game save progress.', 'message');
});
test('names are shown as text, never as HTML', async () => {
  const name = '<i id=x>&"\'';
  put({settings: settings(), players: [player(name, [attempt('2x2', false)])]});
  await load(); click('toStats'); click('wipe'); click('statsHome'); click('toPlayers');
  check(!win.document.getElementById('x'), 'a name was treated as HTML');
  same(names(), [name], 'players');
  check(text('sumBody').includes(name), 'name missing from the summary');
});

/* ---------- questions and answers ---------- */
test('every fact is right in every kind of question', async () => {
  await load();
  let n = 0;
  for (let a = 1; a <= 12; a++) for (let b = a; b <= 12; b++) for (const t of ['mul', 'gap', 'div']) {
    const ways = new Set();
    for (let i = 0; i < 40; i++) {
      const q = win.eval(`makeQuestion([${a},${b}],'${t}')`);
      $('q').textContent = q.text;
      const s = solve();
      same([s.type, s.answer, [s.a, s.b].sort((x, y) => x - y)], [t, q.answer, [a, b]], q.text);
      const m = q.full.match(/^(\d+) ([×÷]) (\d+) = (\d+)$/);
      check(m && (m[2] === '×' ? m[1] * m[3] === +m[4] : m[1] / m[3] === +m[4]), 'wrong full answer: ' + q.full);
      same(q.k, a + 'x' + b, 'fact for ' + q.text);
      ways.add(q.text);
    }
    same(ways.size, a === b ? 1 : 2, `ways round for ${a} and ${b} (${t})`);
    n++;
  }
  same(n, 234, 'facts checked');
});
for (const types of [['mul'], ['gap'], ['div'], ['mul', 'gap', 'div']]) for (const jumble of [false, true])
  test(`the buttons always include the answer: ${types.join(' + ')}, ${jumble ? 'jumbled' : 'in order'}`, async () => {
    let inOrder = 0, asked = 0;
    for (const [tables, max] of [[[1], 10], [[7], 12], [[2, 5, 10], 10], [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 12]]) {
      localStorage.clear(); put({settings: settings({types, jumble, tables, max})});
      await load({seed: asked + 1}); click('start');
      for (let i = 0; i < 100; i++, asked++) {
        const s = solve(), nums = board();
        check(types.includes(s.type), 'kind not chosen: ' + text('q'));
        check(tables.some(t => t === s.a && s.b <= max || t === s.b && s.a <= max), 'outside the chosen tables: ' + text('q'));
        same([nums.length, new Set(nums).size], [12, 12], 'buttons, different buttons');
        check(nums.every(n => Number.isInteger(n) && n > 0), 'odd button in ' + nums);
        check(nums.includes(s.answer), `${text('q')} has no right answer in ${nums}`);
        const sorted = nums.every((n, j) => !j || nums[j - 1] < n);
        if (sorted) inOrder++;
        check(jumble || sorted, 'not in order: ' + nums);
        right();
        if (showing() === 'end') click('again');
      }
    }
    check(!jumble || inOrder < asked / 10, 'jumbled buttons are usually in order');
  });
test('Start is off until a table and a kind of question are picked', async () => {
  await load(); click('none');
  check($('start').disabled, 'Start is on with no tables');
  click('all'); check(!$('start').disabled, 'Start is off');
  $('types').children[0].click();
  check($('start').disabled, 'Start is on with no kinds');
});

/* ---------- scoring ---------- */
test('only a right first try scores', async () => {
  put({settings: settings()});
  await load(); click('start');
  right(); same(text('score'), 'Score 1 / 1', 'after a right answer');
  const x = wrongOnes()[0];
  buzz(x); buzz(x);   // the same wrong button twice is one mistake
  same([text('hint'), text('score')], [`Not ${x}. Have another go!`, 'Score 1 / 1'], 'after one mistake');
  right(); same(text('score'), 'Score 1 / 2', 'after a right second try');
  wrong(); same(text('score'), 'Score 1 / 3', 'after two mistakes');
  same(saved().players[0].attempts.map(a => [a.ok, a.picks.length]), [[true, 0], [false, 1], [false, 2]], 'saved answers');
});
test('buzzing again while the answer is showing does nothing', async () => {
  put({settings: settings()});
  await load(); click('start');
  const a = solve().answer; buzz(a); buzz(a); buzz(board().find(n => n !== a));
  same(text('score'), 'Score 1 / 1', 'score');
  pass(300); same(saved().players[0].attempts.length, 1, 'answers');
});
test('a round with no clock ends after 20 questions', async () => {
  put({settings: settings()});
  await load(); click('start');
  for (let i = 0; i < 20; i++) { same([showing(), text('clock')], ['play', `${i + 1} of 20`], 'question ' + (i + 1)); i === 4 ? wrong() : right(); }
  same([showing(), text('endTitle'), text('endScore')], ['end', 'Well played!', '19 right'], 'end screen');
  same($('endMissed').querySelectorAll('li').length, 1, 'facts to remember');
});
for (const len of [60, 120]) test(`a ${len}-second round ends on time and the clock waits while an answer shows`, async () => {
  put({settings: settings({len})});
  await load(); click('start');
  wrong();   // 2.2 seconds that should not count
  pass(len * 1000 - 500); same(showing(), 'play', 'screen just before the end');
  pass(700); same([showing(), text('endTitle')], ['end', 'Time’s up!'], 'end screen');
});
test('a question already missed counts when the round is stopped', async () => {
  put({settings: settings()});
  await load(); click('start'); right(); buzz(wrongOnes()[0]); click('quit');
  same(saved().players[0].rounds.map(r => [r.right, r.done]), [[1, 2]], 'round');
});
test('stopping before answering saves nothing', async () => {
  put({settings: settings()});
  await load(); click('start'); click('quit');
  same([showing(), saved().players], ['home', undefined], 'screen and saved players');
});
test('best scores compare finished rounds of the same game only', async () => {
  put({settings: settings()});
  await load();
  const play = good => { for (let i = 0; i < 20; i++) i < good ? right() : wrong(); return text('endNote'); };
  click('start'); check(!/best/i.test(play(10)), 'first round should not mention a best');
  click('again'); check(play(12).includes('New best score'), 'better round');
  click('again'); check(play(11).includes('Best for this game: 12.'), 'worse round');
  click('again'); for (let i = 0; i < 15; i++) right(); click('quit');
  click('again'); check(play(13).includes('New best score'), 'a stopped round should not set the best');
  click('endHome'); $('max').children[0].click(); click('start');
  check(!/best/i.test(play(5)), 'a different game should not share the best');
});
test('missed facts come up more often, but not twice running', async () => {
  put({settings: settings({tables: [7]}), players: [player('Ana', Array.from({length: 5}, () => attempt('7x8', false)))]});
  await load(); click('start');
  const seen = {}, recent = [];
  for (let i = 0; i < 3000; i++) {
    const k = win.eval('(() => { const f = chooseFact(), k = factKey(...f); G.recent.push(k); return k; })()');
    check(!recent.slice(-4).includes(k), k + ' came up again within 4 questions');
    recent.push(k); seen[k] = (seen[k] || 0) + 1;
  }
  const others = Object.entries(seen).filter(([k]) => k !== '7x8').map(([, n]) => n);
  same(others.length, 11, 'other facts seen');
  check(seen['7x8'] > 1.5 * Math.max(...others), `7x8 came up ${seen['7x8']} times, others up to ${Math.max(...others)}`);
});
test('tricky practice asks only missed facts, and Progress sorts facts correctly', async () => {
  const a = [['7x8', false], ['6x7', false], ['2x2', true], ['2x2', true], ['3x3', true]].map(x => attempt(...x));
  put({settings: settings(), players: [player('Ana', a)]});
  await load(); click('toStats');
  const cell = (x, y) => $('statsBody').querySelector(`[aria-label^="${x} times ${y}:"]`).className;
  same([cell(7, 8), cell(8, 7), cell(2, 2), cell(3, 3), cell(9, 9)], ['tricky', 'tricky', 'known', 'learning', 'unseen'], 'grid');
  check(text('statsBody').includes('Ana knows 1 of 78'), 'known count');
  click('statTricky');
  for (let i = 0; i < 20; i++) { const s = solve(); check([56, 42].includes(s.a * s.b), 'not a missed fact: ' + text('q')); right(); }
  same(showing(), 'end', 'screen');
});

/* ---------- tricky ones are practice only ---------- */
// Ana has missed 7 × 8 and has one regular round saved.
const missed = () => player('Ana', [attempt('7x8', false)],
  [{id: '7|mul|12|0', complete: true, right: 0, done: 1, t: 1767225600000, name: '7 times'}]);
const startTricky = async () => {
  put({settings: settings({tables: [7]}), players: [missed()]});
  await load(); click('toStats'); click('statTricky');
};
// Changing a setting saves everything the game is holding, so nothing can hide in memory.
const savedNow = () => { click('sound'); return saved().players; };
const grid78 = () => { click('toStats'); return $('statsBody').querySelector('[aria-label^="7 times 8:"]').className; };
test('a finished tricky round does not change progress', async () => {
  await startTricky();
  for (let i = 0; i < 20; i++) i === 3 ? wrong() : right();
  same([showing(), text('endScore'), text('endNote')],
    ['end', '19 right', 'Out of 20 questions, first try. This was practice, so it doesn’t change your progress.'], 'end screen');
  same($('endMissed').querySelectorAll('li').length, 1, 'facts to remember');
  same(savedNow(), [missed()], 'saved player');
  same(grid78(), 'tricky', '7 × 8 in the grid');
});
test('a tricky round stopped early does not change progress', async () => {
  await startTricky();
  right(); buzz(wrongOnes()[0]); click('quit');
  same(text('endScore'), '1 right', 'score');
  same(savedNow(), [missed()], 'saved player');
});
test('playing a tricky round again is still only practice', async () => {
  await startTricky();
  for (let i = 0; i < 20; i++) right();
  click('again');
  for (let i = 0; i < 20; i++) { const s = solve(); same(s.a * s.b, 56, text('q')); right(); }
  same(savedNow(), [missed()], 'saved player');
});
test('a tricky fact is cleared by the regular game, even after practice', async () => {
  await startTricky();
  right(); click('quit'); click('endHome'); click('start');
  let hits = 0;
  while (hits < 3) {
    if (showing() === 'end') click('again');
    const s = solve(); if (s.a * s.b === 56) hits++;
    right();
  }
  if (showing() === 'play') click('quit');
  const p = saved().players[0];
  same(p.attempts.filter(x => x.k === '7x8').map(x => x.ok), [false, true, true, true], 'saved 7 × 8 answers');
  check(p.rounds.length > 1, 'regular round not saved');
  same(grid78(), 'known', '7 × 8 in the grid');
});

/* ---------- typing, and the visit counter ---------- */
test('answers can be typed, corrected and cleared', async () => {
  put({settings: settings({tables: [12]})});
  await load(); click('start');
  type(solve().answer); same(text('score'), 'Score 1 / 1', 'typed answer'); pass(300);
  const a = solve().answer, q = text('q');
  [...String(a), '9'].slice(0, 3).forEach(d => key(d));
  if (a < 100) key('Backspace');
  key('Enter'); same(text('score'), 'Score 2 / 2', 'corrected answer'); pass(300);
  const q2 = text('q'); key('9'); key('Escape'); same(text('q'), q2, 'question after Escape');
  key('Enter'); same(text('hint'), '', 'hint after Enter with nothing typed');
  type(999); same(text('hint'), 'Not 999. Have another go!', 'wrong number that has no button');
  type(solve().answer); same(text('score'), 'Score 2 / 3', 'right second try');
});
test('only finished rounds are counted, with no names or scores', async () => {
  put({settings: settings(), players: [player('Ana')]});
  await load(); click('start'); right(); click('quit');
  same(counted, [], 'counted after stopping');
  click('again'); for (let i = 0; i < 20; i++) right();
  same(counted, [{path: 'round-finished', title: 'Round finished', event: true}], 'counted after finishing');
});
for (const counter of ['missing', 'broken']) test(`rounds still finish when the counter is ${counter}`, async () => {
  put({settings: settings()});
  await load({counter}); click('start'); for (let i = 0; i < 20; i++) right();
  same([showing(), text('endScore')], ['end', '20 right'], 'end screen');
});

(async () => {
  const results = [];
  for (const t of tests) {
    errors = []; localStorage.clear();
    let error;
    try { await t.run(); } catch (e) { error = e.message; }
    if (!error && errors.length) error = 'Error in the game: ' + errors.join('; ');
    results.push({name: t.name, error});
  }
  await fetch('/results', {method: 'POST', body: JSON.stringify(results)});
})();
