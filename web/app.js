import { STOPS } from '../src/shape/stopgo.js';
import { USUAL } from '../src/wish/wish.js';
import { count, pathTo, plain, tellSize, tellWhy } from '../src/view/tell.js';
import { Drawing } from './drawing.js';
import { EXAMPLES } from './examples.js';

/**
 * @typedef {import('../src/plan/machine.js').Machine} Machine
 * @typedef {import('../src/wish/wish.js').MoveWish} MoveWish
 * @typedef {import('../src/wish/wish.js').Build} Build
 * @typedef {import('../src/check/check.js').Report} Report
 */

const TURN = 2 * Math.PI;
/** @template {Element} [T=HTMLElement] @param {string} id @returns {T} */
const get = (id) => /** @type {T} */ (/** @type {unknown} */ (document.getElementById(id)));
const stage = /** @type {SVGSVGElement} */ (get('machine'));

/** What is being asked for. */
const wish = { title: '', within: 0.001, moves: /** @type {MoveWish[]} */ ([]), build: { ...USUAL } };
/** @type {Drawing | undefined} */
let drawing;
/** @type {Uint8Array<ArrayBuffer> | undefined} */
let pdf;
let chosen = 0;
let running = false;

/* ---------- asking ---------- */

/** @type {Worker | undefined} */
let worker;
let busy = false;
let timer = 0;

/** @param {object} message */
function ask(message) {
  // Someone who changes their mind should not wait for the old answer.
  if (busy || !worker) {
    worker?.terminate();
    worker = new Worker('/web/worker.js', { type: 'module' });
    worker.addEventListener('message', ({ data }) => answer(data));
    worker.addEventListener('error', () => answer({ kind: 'failed', asked: 'design', message: 'Something went wrong in the page itself. Load it again.' }));
  }
  busy = true;
  worker.postMessage(message);
}

function changed() {
  clearTimeout(timer);
  for (const id of ['save', 'open', 'check']) get(id).toggleAttribute('disabled', true);
  get('mat').classList.add('busy');
  get('size').textContent = 'Looking for gears that fit...';
  timer = window.setTimeout(() => ask({ kind: 'design', wish }), 350);
}

/** @param {{ kind: 'designed', machine: Machine, sheets: number, pdf: Uint8Array<ArrayBuffer> } | { kind: 'checked', report: Report } | { kind: 'failed', asked: string, message: string }} data */
function answer(data) {
  busy = false;
  if (data.kind === 'checked') return showReport(data.report);
  if (data.kind === 'failed' && data.asked === 'check') return showReport(data.message);
  const problem = get('problem');
  get('mat').classList.remove('busy');
  get('mat').classList.toggle('wrong', data.kind === 'failed');
  problem.hidden = data.kind !== 'failed';
  get('report').replaceChildren();
  if (data.kind === 'failed') {
    problem.textContent = data.message;
    get('size').textContent = '';
    return;
  }
  ({ pdf } = data);
  for (const id of ['save', 'open', 'check']) get(id).toggleAttribute('disabled', false);
  get('name').textContent = data.machine.wish.title;
  get('size').textContent = `${tellSize(data.machine, data.sheets)}.`;
  drawing = new Drawing(stage, data.machine, pick);
  chosen = Math.min(chosen, data.machine.outs.length - 1);
  showLever();
  showOuts();
  choose(chosen);
}

/* ---------- the wish, as sentences ---------- */

/** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {Record<string, unknown>} properties @param {(Node | string)[]} [children] @returns {HTMLElementTagNameMap[K]} */
function make(tag, properties, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, properties);
  node.append(...children);
  return node;
}

/** @template T @param {T} on @param {keyof T & string} key @param {string} label @param {{ min?: number, max?: number, step?: string }} [range] */
function numberBox(on, key, label, { min = 0.01, max = 1e6, step = 'any' } = {}) {
  const input = make('input', { type: 'number', value: String(on[key]), min, max, step, required: true, ariaLabel: label });
  input.addEventListener('input', () => {
    if (!input.validity.valid) return;
    on[key] = /** @type {T[keyof T & string]} */ (input.valueAsNumber);
    changed();
  });
  return input;
}

/** @param {{ name: string }} on @param {string} label */
function nameBox(on, label) {
  const input = make('input', { className: 'name', value: on.name, maxLength: 24, required: true, ariaLabel: label, pattern: '[ -~]+' });
  input.addEventListener('input', () => {
    if (!input.validity.valid) return;
    on.name = input.value;
    changed();
  });
  return input;
}

/** @param {MoveWish} move */
function wayBox(move) {
  const select = make('select', { ariaLabel: `Direction of ${move.name}` }, [
    new Option('either way', 'any'),
    new Option('the same way as the handle', 'same'),
    new Option('the other way from the handle', 'opposite'),
  ]);
  select.value = move.way;
  select.addEventListener('change', () => {
    move.way = /** @type {MoveWish['way']} */ (select.value);
    changed();
  });
  return select;
}

/** @param {string} text @param {() => void} act */
function dropButton(text, act) {
  const button = make('button', { type: 'button', className: 'drop', textContent: text });
  button.addEventListener('click', () => {
    act();
    showMoves();
    changed();
  });
  return button;
}

function showMoves() {
  get('moves').replaceChildren(...wish.moves.map((move, i) => {
    const drop = dropButton('Take it away', () => wish.moves.splice(i, 1));
    const name = nameBox(move, 'Name');
    if (move.kind === 'turn') return make('div', { className: 'move' }, [name, ' goes round ', numberBox(move, 'turns', `Turns of ${move.name}`), ' times for every ', numberBox(move, 'handle', `Handle turns for ${move.name}`), ' turns of the handle, ', wayBox(move), '. ', drop]);
    if (move.kind === 'step') return make('div', { className: 'move' }, [name, ' has ', numberBox(move, 'stops', `Stops of ${move.name}`, { min: STOPS.fewest, max: STOPS.most, step: '1' }), ' stops. It jumps to the next one every ', numberBox(move, 'handle', `Handle turns for ${move.name}`), ' turns of the handle, ', wayBox(move), ', and waits in between. ', drop]);
    const speeds = move.speeds.map((speed, n) => make('span', { className: 'speed' }, [
      nameBox(speed, 'Name of the speed'), ' ', numberBox(speed, 'turns', `Turns at ${speed.name}`), ' for ', numberBox(speed, 'handle', `Handle turns at ${speed.name}`), ' of the handle ',
      ...(move.speeds.length > 2 ? [dropButton('remove', () => move.speeds.splice(n, 1))] : []),
    ]));
    const more = move.speeds.length < 3 ? [dropButton('Add a third speed', () => move.speeds.push({ name: 'middle', handle: 2, turns: 1 })), ' '] : [];
    return make('div', { className: 'move' }, ['A lever changes the speed of ', name, ', which turns ', wayBox(move), ':', ...speeds, ...more, drop]);
  }));
  const full = wish.moves.length >= 6;
  for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-add]'))) {
    button.disabled = full || (button.dataset.add === 'lever' && wish.moves.some((m) => m.kind === 'lever'));
  }
}

/** A name nobody uses yet. @param {string} base */
function freshName(base) {
  const used = new Set(wish.moves.map((m) => m.name.toLowerCase()));
  for (let i = 1; ; i++) {
    const name = i === 1 ? base : `${base} ${i}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}

for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-add]'))) {
  button.addEventListener('click', () => {
    const { add } = button.dataset;
    if (add === 'turn') wish.moves.push({ kind: 'turn', name: freshName('Dial'), handle: 3, turns: 1, way: 'any' });
    if (add === 'step') wish.moves.push({ kind: 'step', name: freshName('Jumper'), handle: 1, stops: 6, way: 'any' });
    if (add === 'lever') wish.moves.push({ kind: 'lever', name: freshName('Wheel'), way: 'any', speeds: [{ name: 'slow', handle: 2, turns: 1 }, { name: 'fast', handle: 1, turns: 1 }] });
    showMoves();
    changed();
    get('moves').querySelector('.move:last-child input')?.scrollIntoView({ block: 'nearest' });
  });
}

const example = /** @type {HTMLSelectElement} */ (get('example'));
example.append(...EXAMPLES.map((e, i) => new Option(e.title, String(i))));
example.addEventListener('change', () => load(Number(example.value)));

/** @param {number} i */
function load(i) {
  const from = EXAMPLES[i] ?? EXAMPLES[0];
  if (!from) return;
  wish.title = from.title;
  wish.moves = structuredClone(from.moves);
  chosen = 0;
  /** @type {HTMLInputElement} */ (get('title')).value = wish.title;
  showMoves();
  changed();
}

get('title').addEventListener('input', (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  if (!input.validity.valid) return;
  wish.title = input.value;
  changed();
});
for (const key of /** @type {const} */ (['card', 'axle', 'tooth', 'slack'])) {
  const input = /** @type {HTMLInputElement} */ (get(key));
  input.required = true;
  input.value = String(wish.build[key]);
  input.addEventListener('input', () => {
    if (!input.validity.valid) return;
    wish.build[key] = input.valueAsNumber;
    changed();
  });
}
get('paper').addEventListener('change', (event) => {
  wish.build.paper = /** @type {Build['paper']} */ (/** @type {HTMLSelectElement} */ (event.target).value);
  changed();
});
const within = /** @type {HTMLSelectElement} */ (get('within'));
within.value = String(wish.within);
within.addEventListener('change', () => {
  wish.within = Number(within.value);
  changed();
});
get('wish').addEventListener('submit', (event) => event.preventDefault());

/* ---------- turning it ---------- */

/** @param {number} handle */
function turnTo(handle) {
  drawing?.turn(handle);
  showTurns();
}

/** @param {boolean} on */
function run(on) {
  running = on;
  get('run').textContent = on ? 'Stop' : 'Turn the handle';
  if (on) requestAnimationFrame((start) => frame(start, start));
}

/** @param {number} now @param {number} before */
function frame(now, before) {
  if (!running) return;
  const pace = /** @type {HTMLInputElement} */ (get('pace')).valueAsNumber;
  if (drawing) turnTo(drawing.motion.handle + pace * TURN * Math.min(0.1, (now - before) / 1000));
  requestAnimationFrame((next) => frame(next, now));
}
get('run').addEventListener('click', () => run(!running));
get('more').addEventListener('click', () => drawing && turnTo(drawing.motion.handle + TURN / 24));
get('less').addEventListener('click', () => drawing && turnTo(drawing.motion.handle - TURN / 24));

/** Where the pointer is, as an angle around the handle. @param {PointerEvent} event */
function around(event) {
  const matrix = stage.getScreenCTM();
  const hub = drawing?.machine.axles[0];
  if (!matrix || !hub) return 0;
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return Math.atan2(p.y - hub.y, p.x - hub.x);
}
let grabbed = /** @type {number | undefined} */ (undefined);
stage.addEventListener('pointerdown', (event) => {
  if (event.target !== drawing?.crank) return;
  run(false);
  grabbed = around(event);
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener('pointermove', (event) => {
  if (grabbed === undefined || !drawing) return;
  const now = around(event);
  const step = Math.atan2(Math.sin(now - grabbed), Math.cos(now - grabbed));
  grabbed = now;
  turnTo(drawing.motion.handle + step);
});
for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, () => (grabbed = undefined));

/* ---------- the lever ---------- */

function showLever() {
  const lever = drawing?.machine.lever;
  const box = get('lever');
  if (!lever) return box.replaceChildren();
  const stops = lever.places.flatMap((p, i) => [{ text: p.name, place: i, rest: 0 }, ...(i < lever.rests.length ? [{ text: 'rest', place: -1, rest: i }] : [])]);
  box.replaceChildren('Lever', ...stops.map(({ text, place, rest }) => {
    const button = make('button', { type: 'button', textContent: text });
    button.setAttribute('aria-pressed', String(place === drawing?.motion.place));
    button.addEventListener('click', () => {
      for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === button));
      swing(place, rest);
    });
    return button;
  }));
}

/** Lets the gear be seen on its way. @param {number} place @param {number} rest */
function swing(place, rest) {
  const { motion, machine } = /** @type {Drawing} */ (drawing);
  const { lever } = machine;
  if (!lever) return;
  const from = motion.leverAngle;
  const to = (place >= 0 ? lever.places[place]?.angle : lever.rests[rest]) ?? from;
  const steps = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.ceil(Math.abs(to - from) / 0.08);
  const own = drawing;
  let i = 0;
  const go = () => {
    if (drawing !== own) return;
    if (++i >= steps) {
      motion.shift(place, rest);
      own?.draw();
      showTurns();
      choose(chosen);
      return;
    }
    if (motion.place >= 0) motion.shift(-1, 0);
    motion.leverAngle = from + ((to - from) * i) / steps;
    motion.turn(motion.handle);
    own?.draw();
    requestAnimationFrame(go);
  };
  go();
}

/* ---------- saying what happens ---------- */

function showOuts() {
  get('outs').replaceChildren(...(drawing?.machine.wish.moves ?? []).map((move, i) => {
    const button = make('button', { type: 'button', className: 'out' }, [move.name, make('output', {})]);
    button.addEventListener('click', () => choose(i));
    return button;
  }));
  showTurns();
}

function showTurns() {
  get('outs').querySelectorAll('output').forEach((node, i) => {
    const turns = drawing?.turns(i) ?? 0;
    const back = turns < -0.005 !== (drawing?.motion.handle ?? 0) < 0;
    node.textContent = `${Math.abs(turns).toFixed(2)} turns${Math.abs(turns) > 0.005 && back ? ', against the handle' : ''}`;
  });
}

/** @param {number} index */
function choose(index) {
  if (!drawing) return;
  chosen = index;
  const { machine, motion } = drawing;
  const idle = machine.lever?.move === index && motion.place < 0;
  const place = Math.max(0, motion.place);
  get('outs').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
  const axle = machine.outs[index] ?? 0;
  drawing.show(new Set(idle ? [] : pathTo(machine, axle, place).flatMap((j) => [j.driver, j.driven])));
  get('whose').textContent = `Why ${machine.wish.moves[index]?.name ?? ''} moves like that`;
  const lines = idle ? ['The lever rests between two speeds, so nothing pushes it.'] : tellWhy(machine, index, place);
  get('why').replaceChildren(...lines.map((line) => make('li', { textContent: line })));
}

/** Clicking a gear shows something it helps to move. @param {number} wheel */
function pick(wheel) {
  if (!drawing) return;
  const { machine, motion } = drawing;
  const helps = machine.outs.findIndex((axle) => pathTo(machine, axle, Math.max(0, motion.place)).some((j) => j.driver === wheel || j.driven === wheel));
  if (helps >= 0) choose(helps);
}

/* ---------- the sheets ---------- */

const link = () => URL.createObjectURL(new Blob(pdf ? [pdf] : [], { type: 'application/pdf' }));
get('save').addEventListener('click', () => {
  const href = link();
  make('a', { href, download: `${(drawing?.machine.wish.title ?? 'machine').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'machine'}.pdf` }).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
});
get('open').addEventListener('click', () => window.open(link(), '_blank', 'noopener'));
get('check').addEventListener('click', () => {
  get('check').toggleAttribute('disabled', true);
  get('report').className = '';
  get('report').textContent = 'Putting the machine together from the printed sheets...';
  ask({ kind: 'check', pdf, wish: drawing?.machine.wish });
});

/** @param {Report | string} report */
function showReport(report) {
  get('check').toggleAttribute('disabled', false);
  const box = get('report');
  box.className = typeof report === 'string' ? 'bad' : '';
  if (typeof report === 'string') return box.replaceChildren(make('p', { textContent: `These sheets would not work. ${report}` }));
  box.replaceChildren(
    make('p', { textContent: `It works. The machine was put together again from the printed shapes alone, and the handle was turned. ${count(report.touching, 'pair')} of pieces pushed each other without jamming, and ${report.apart.toLocaleString('en')} others stayed clear.` }),
    ...report.seen.map((s) => make('p', { textContent: `${s.name}${s.at ? `, ${s.at}` : ''}: ${Math.abs(s.speed) > 1 ? `${plain(Math.abs(s.speed))} turns for one turn` : `one turn for ${plain(Math.abs(1 / s.speed))} ${Math.abs(s.speed) > 0.9999 ? 'turn' : 'turns'}`} of the handle${s.busy < 1 ? `, moving ${Math.round(s.busy * 100)}% of the time` : ''}.` })),
  );
}

load(0);
