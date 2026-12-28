import { Client, type Room } from '@colyseus/sdk';
import { GOOD_MS, HOME, OK_MS, REACH, PLACES, RING_CHARGE, RING_MS, TRAINER, WARDROBE, apart, cleanLook, other, receiver, seenAt, type Look, type Place, type Player, type Shot, type Spot, type State, type Time } from '../shared/rules.ts';
import { drums, pointSound, setSound, unlockAudio } from './audio.ts';
import { qr } from './qr.ts';
import { IDLE, Lesson } from './lesson.ts';
import { View } from './scene.ts';

interface Update { you: Player; state: State; opponentHere: boolean; practice: boolean; time: Time; place: Place; looks: [Look, Look]; pos: [Spot, Spot] }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const TOKEN = 'pok-reconnect';

const client = new Client(import.meta.env.DEV ? `http://${location.hostname}:2567` : location.origin);
const view = new View($<HTMLCanvasElement>('view'));

let room: Room | undefined;
let latest: Update | undefined;
let clockOffset = 0;
let lastErr = 0; // how late the last press was, negative when early
let swungAt = 0; // start time of the flight already swung at
let resultTimer = 0;
let rimTimer = 0; // tells of a missed ring shot when the ball strikes the rim
let held = 0; // timer for a hit the ball has not reached yet
let told: Spot = HOME, toldAt = 0; // the last position sent
let lesson: Lesson | undefined;

const serverNow = () => performance.now() + clockOffset;
const show = (id: string, visible: boolean) => { $(id).hidden = !visible; };

type Screen = 'home' | 'player' | 'setup' | 'join';
let screenName: Screen = 'home';
const LOOK = 'pok-look', LEARNED = 'pok-learned-2';
let myLook = cleanLook(JSON.parse(localStorage.getItem(LOOK) ?? 'null'));
let practice = false; // what the setup screen is for
const chosen = (what: 'time' | 'place') => new FormData($<HTMLFormElement>('setup')).get(what) as string;
const chosenTime = () => chosen('time') as Time, chosenPlace = () => chosen('place') as Place;

function openScreen(name: Screen) {
  screenName = name;
  for (const el of document.querySelectorAll<HTMLElement>('[data-screen]')) el.hidden = el.dataset.screen !== name;
  $('error').textContent = '';
  view.fitting(name === 'player');
}

function showMenu(message = '', name: Screen = 'home') {
  clearTimeout(resultTimer);
  clearTimeout(held);
  clearTimeout(rimTimer);
  sessionStorage.removeItem(TOKEN);
  lesson?.stop();
  room = latest = lesson = undefined;
  view.apply(IDLE, 0);
  view.place(0, HOME, HOME);
  letGo();
  for (const id of ['hud', 'lobby', 'result', 'leave', 'actions', 'pad', 'lesson', 'hand']) show(id, false);
  $<HTMLDialogElement>('leaveAsk').close();
  show('menu', true);
  view.besideMenu(true);
  view.setTime(chosenTime());
  void view.setPlace(chosenPlace());
  view.dress(myLook, TRAINER);
  openScreen(name);
  $('actions').classList.remove('guided');
  $('error').textContent = message;
  void updateIfOld();
}

/** A page left open keeps its old game after an update, so at the menu it checks and reloads itself. */
async function updateIfOld() {
  if (!import.meta.env.PROD || room || lesson) return;
  const page = await fetch('/', { cache: 'no-store' }).then((r) => r.text()).catch(() => '');
  if (page.includes('/assets/') && !page.includes(new URL(import.meta.url).pathname) && !room && !lesson) location.reload();
}
addEventListener('visibilitychange', () => { if (!document.hidden && !$('menu').hidden) void updateIfOld(); });

/** Estimates the server clock from the quickest of a few round trips. */
async function syncClock(r: Room) {
  let best = Infinity;
  for (let i = 0; i < 6; i++) {
    const sent = performance.now();
    const time: number = await r.request('sync');
    const trip = performance.now() - sent;
    if (trip < best) {
      best = trip;
      clockOffset = time - (sent + trip / 2);
    }
  }
}

/** Draws the code that rivals scan. Opened on this computer as "localhost", a phone needs its network address instead. */
let inviteLink = '';
async function invite(code: string) {
  if (inviteLink.endsWith(code)) return;
  const link = (origin: string) => `${origin}/?room=${code}`;
  inviteLink = link(location.origin);
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    const address = await fetch('/address').then((r) => (r.ok ? r.text() : '')).catch(() => '');
    if (room?.roomId !== code) return;
    if (address) inviteLink = link(`http://${address}:${location.port || 80}`);
  }
  const grid = qr(inviteLink);
  $('qr').toggleAttribute('hidden', !grid);
  $('qr').firstElementChild!.setAttribute('d', (grid ?? []).flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join(''));
  show('wifi', location.protocol === 'http:');
}

async function enter(joining: Promise<Room>, failure: string) {
  const buttons = $('menu').querySelectorAll('button');
  buttons.forEach((b) => { b.disabled = true; });
  $('error').textContent = '';
  try {
    const r = await joining;
    room = r;
    r.reconnection.minUptime = 0;
    r.reconnection.maxRetries = 30;
    const saveToken = () => sessionStorage.setItem(TOKEN, r.reconnectionToken);
    saveToken();
    r.onMessage('state', (u: Update) => { if (room === r) receive(u); });
    r.onMessage('move', (at: Spot) => { if (room === r) view.rivalAt(at); });
    r.onDrop(() => { $('status').textContent = 'Connection lost. Reconnecting…'; });
    r.onReconnect(() => { saveToken(); void syncClock(r).catch(() => {}); });
    r.onLeave(() => { if (room === r) showMenu('You were disconnected from the match.'); });
    await syncClock(r);
  } catch {
    if (!room) showMenu(failure, screenName);
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}

/** Maya numbers: a dot is one, a bar is five, a shell is zero. */
function mayaNumber(n: number) {
  if (!n) return '<path d="M2 12Q12 2 22 12Q12 22 2 12zM8 8.5Q11 12 8 15.5M12 7V17M16 8.5Q13 12 16 15.5" fill="none" stroke-width="1.8"/>';
  const dots = n % 5, bars = Math.floor(n / 5), high = dots ? 7 : 0, top = 12 - (high + bars * 6) / 2;
  return Array.from({ length: dots }, (_, i) => `<circle cx="${12 + (i - (dots - 1) / 2) * 6}" cy="${top + 2.5}" r="1.9"/>`).join('')
    + Array.from({ length: bars }, (_, i) => `<rect x="2" y="${top + high + i * 6}" width="20" height="3.6" rx="1"/>`).join('');
}

function statusText({ you, state, place }: Update): string {
  const { event, phase } = state;
  const mine = event.by === you;
  if (phase !== 'over' && !state.online[other(you)]) return 'Your rival lost connection. Waiting…';
  switch (event.type) {
    case 'start': return `${PLACES[place].temple}, ${PLACES[place].site}`;
    case 'serve': return mine ? 'You serve. Get ready for the return' : 'The ball is coming to you';
    case 'miss': return mine ? 'Second bounce! Point to your rival' : 'It bounced twice. Your point!';
    case 'fault': return mine ? 'Too loose for that shot. Point to your rival' : 'Their shot fell short. Your point!';
    case 'ring': return mine ? 'Through the ring!' : 'Your rival found the ring!';
    default:
      if (state.flight?.shot === 'clang') return serverNow() < seenAt(state.flight) ? '' : mine ? 'Rebound! Hit it again' : 'They missed the ring and must hit the rebound';
      if (state.charge[you] >= RING_CHARGE) return 'Ring is ready! Press it to win';
      return state.rally >= 6 ? `Rally ${state.rally}` : '';
  }
}

/** An early tap is answered before the ball gets there; show the hit when it does. */
function receive(u: Update) {
  clearTimeout(held);
  const f = u.state.flight;
  const wait = latest && f && u.state.event.type !== 'serve' && f.start !== latest.state.flight?.start ? f.start - serverNow() : 0;
  if (wait > 8) held = window.setTimeout(() => apply(u), wait);
  else apply(u);
}

/** Words that pop up over the court after a hit. */
function praise(text: string) {
  const grade = $('grade');
  grade.textContent = text;
  grade.classList.remove('show');
  void grade.offsetWidth; // restarts the animation
  grade.classList.add('show');
}

function apply(u: Update) {
  clearTimeout(rimTimer);
  const before = latest;
  if (!before) view.place(u.you, u.pos[u.you], u.pos[other(u.you)]);
  latest = u;
  const { you, state } = u;
  const playing = state.phase !== 'waiting';
  show('menu', false);
  view.besideMenu(false);
  view.setTime(u.time);
  void view.setPlace(u.place);
  view.fitting(false);
  view.dress(u.looks[you], u.looks[other(you)]);
  show('leave', true);
  show('lobby', !playing);
  show('hud', playing);
  for (const id of ['actions', 'pad']) show(id, playing && state.phase !== 'over');
  $('roomCode').textContent = room!.roomId;
  if (!playing) void invite(room!.roomId);
  $('myScore').textContent = String(state.score[you]);
  $('theirScore').textContent = String(state.score[other(you)]);
  $('myGlyph').innerHTML = mayaNumber(state.score[you]);
  $('theirGlyph').innerHTML = mayaNumber(state.score[other(you)]);
  $('theirName').textContent = u.practice ? 'Trainer' : 'Rival';
  $('status').textContent = statusText(u);

  const { event } = state, missed = state.flight?.shot === 'clang' ? state.flight : null;
  if (missed && serverNow() < seenAt(missed)) rimTimer = window.setTimeout(() => {
    $('status').textContent = statusText(u);
    if (event.by === you) praise(`Off the rim! ${Math.abs(lastErr) <= RING_MS ? 'Get closer' : lastErr < 0 ? 'Too early' : 'Too late'}`);
  }, seenAt(missed) - serverNow());
  else if (!missed && event.grade && event.by === you && event.type !== 'fault' && state.flight?.start !== before?.state.flight?.start) praise({ perfect: 'Perfect!', good: 'Good', ok: 'Just made it' }[event.grade]);
  if (before && before.state.phase !== state.phase && (state.phase === 'over' || (state.phase === 'point' && event.type !== 'start'))) {
    pointSound(state.phase === 'over' ? state.winner === you : event.by !== you);
  }
  view.apply(state, you);

  if (state.phase !== 'over') {
    clearTimeout(resultTimer);
    show('result', false);
  } else if (before?.state.phase !== 'over') {
    clearTimeout(resultTimer);
    const wait = event.type === 'ring' && state.flight ? state.flight.start + state.flight.dur - serverNow() + 2600 : 2600; // the moment first, then the result
    resultTimer = window.setTimeout(() => { show('result', true); $('rematch').focus(); }, wait);
  }
  if (state.phase === 'over') showResult(u);
}

function showResult({ you, state, opponentHere }: Update) {
  const won = state.winner === you;
  $('resultTitle').textContent = won ? 'You win!' : 'Rival wins';
  const score = `${state.score[you]} to ${state.score[other(you)]}`;
  let text = state.event.type === 'ring' ? `A shot through the ring ended it at ${score}.`
    : state.event.type === 'forfeit' ? `Your rival left at ${score}.` : `Final score ${score}.`;
  if (opponentHere && state.rematch[other(you)]) text += ' Your rival wants to play again.';
  if (!opponentHere && state.event.type !== 'forfeit') text += ' Your rival has left.';
  $('resultText').textContent = text;
  const button = $<HTMLButtonElement>('rematch');
  button.disabled = !opponentHere || state.rematch[you];
  button.textContent = state.rematch[you] ? 'Waiting for your rival…' : 'Play again';
}

// --- Playing ---

/** Hits the ball, or returns false when it is too soon or too far. */
function swing(shot: Shot, at: number): boolean {
  if (lesson) return lesson.swing(shot, at);
  const f = latest?.state.flight;
  if (!room || !latest || latest.state.phase !== 'rally' || !f || receiver(f) !== latest.you || swungAt === f.start) return true;
  const t = at + clockOffset;
  const err = t - (f.start + f.dur);
  if (err < -OK_MS || view.far > REACH) return false;
  swungAt = f.start;
  lastErr = err;
  view.swing(shot, err);
  const flip = latest.you === 0 ? 1 : -1;
  room.send('swing', { t, shot, at: view.spot, aim: Math.hypot(stick.x, stick.z) > 0.3 ? { x: stick.x * flip, z: stick.z } : undefined });
  navigator.vibrate?.(15);
  return true;
}

const FORGIVE_MS = 700; // a press this long before the ball still counts
let early: Shot | null = null; // a press that came too soon, kept until it can be used
let due: number | null = null; // how long until the ball arrives, as of the last picture
const ringReady = () => !!lesson || (latest?.state.charge[latest.you] ?? 0) >= RING_CHARGE;

/** The first moment, before the ball arrives, when this shot turns out well. */
const opens = (shot: Shot) => (shot === 'safe' ? OK_MS : GOOD_MS) - 20;

function press(shot: Shot, at: number) {
  const b = actions.find((a) => a.dataset.shot === shot)!;
  b.classList.remove('pressed');
  void b.offsetWidth;
  b.classList.add('pressed');
  if (shot === 'ring' && !ringReady()) return void ($('status').textContent = `Ring opens after ${RING_CHARGE - latest!.state.charge[latest!.you]} more returns`);
  if (due === null) return;
  early = null;
  const soon = due > opens(shot) && !(lesson && due > FORGIVE_MS); // the guide explains a press that is far too soon
  if ((soon || !swing(shot, at)) && due < FORGIVE_MS && shot !== 'ring') early = shot; // the ring needs its own timing
}

/** Uses a press that came a little too soon, once the ball and the player are there. */
function useEarly() {
  if (due === null) early = null;
  else if (early && due <= opens(early) && view.far <= REACH && swing(early, performance.now())) early = null;
}


/** When the finger really touched, which can be a frame or more before this code runs. */
const touchedAt = (e: Event) => {
  const now = performance.now();
  return Math.min(now, Math.max(now - 120, e.timeStamp));
};

const actions = [...document.querySelectorAll<HTMLButtonElement>('#actions button')];
const box = $('actions');
// The whole lower right side listens, and the nearest button gets the touch, so a thumb need not be exact.
box.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  let best = actions[0], least = Infinity;
  for (const b of actions) {
    const r = b.getBoundingClientRect(), gap = Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) - r.width / 2;
    if (gap < least) [best, least] = [b, gap];
  }
  // Act on the touch itself: waiting for the click would make every hit late.
  if (least < 56) press(best.dataset.shot as Shot, touchedAt(e));
});
box.addEventListener('contextmenu', (e) => e.preventDefault());
for (const button of actions) button.addEventListener('click', (e) => { if (e.detail === 0) press(button.dataset.shot as Shot, performance.now()); }); // keyboard and screen readers

/** Closes a gold circle on the buttons as the ball arrives, and says when to press. */
function cueButtons() {
  const far = due !== null && view.far > REACH;
  const now = due !== null && !far && Math.abs(due) <= GOOD_MS;
  const ready = ringReady(), ring = actions.find((b) => b.dataset.shot === 'ring')!;
  for (const button of actions) {
    button.classList.toggle('idle', due === null);
    button.classList.toggle('now', button === ring ? ready && now && Math.abs(due!) <= RING_MS : now);
  }
  const charge = ready ? RING_CHARGE : latest?.state.charge[latest.you] ?? 0;
  ring.classList.toggle('locked', !ready);
  ring.classList.toggle('ready', ready && !lesson);
  ring.style.setProperty('--charge', String(charge / RING_CHARGE));
  const note = ready ? 'wins it all' : `${charge} of ${RING_CHARGE}`;
  if ($('ringNote').textContent !== note) $('ringNote').textContent = note;
  box.classList.toggle('closing', due !== null && due < 1100 && due > -GOOD_MS);
  if (due !== null) box.style.setProperty('--close', String(1 + Math.max(0, due) / 1100));
  const prompt = early && !now ? (far ? 'Keep running' : 'Got it!') : now ? 'Press now!' : far ? 'Run to the circle' : due !== null && due > 0 ? 'Wait…' : '';
  if ($('prompt').textContent !== prompt) $('prompt').textContent = prompt;
  $('prompt').classList.toggle('now', now);
}

// --- Moving ---

let stick: Spot = { x: 0, z: 0 };
const DEAD = 0.14; // a resting thumb is never quite still
/** Sets the stick, from -1 to 1 each way, with z towards the rival. */
function push(x: number, z: number) {
  const far = Math.hypot(x, z), use = far < DEAD ? 0 : (Math.min(1, far) - DEAD) / (1 - DEAD) / far;
  stick = { x: x * use, z: z * use };
  view.steer(stick);
  const show = Math.min(1, 1 / (far || 1)) * 2.4;
  $('knob').style.translate = `${x * show}rem ${-z * show}rem`;
}

// The stick jumps to wherever the thumb lands on the left side, so there is no need to look for it.
const pad = $('pad'), base = $('stick');
let thumb: number | null = null, centre = { x: 0, y: 0 };
const drag = (e: PointerEvent) => {
  const reach = base.offsetWidth * 0.4;
  push((e.clientX - centre.x) / reach, (centre.y - e.clientY) / reach);
};
function letGo() {
  thumb = null;
  base.removeAttribute('style');
  push(0, 0);
}
pad.addEventListener('pointerdown', (e) => {
  if (thumb !== null) return;
  thumb = e.pointerId;
  pad.setPointerCapture(e.pointerId);
  centre = { x: e.clientX, y: e.clientY };
  const box = pad.getBoundingClientRect(), half = base.offsetWidth / 2;
  Object.assign(base.style, { left: `${e.clientX - box.left - half}px`, top: `${e.clientY - box.top - half}px`, bottom: 'auto' });
  drag(e);
});
pad.addEventListener('pointermove', (e) => { if (e.pointerId === thumb) drag(e); });
for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) pad.addEventListener(end, (e) => { if (e.pointerId === thumb) letGo(); });
pad.addEventListener('contextmenu', (e) => e.preventDefault());

const keys = new Set<string>();
const WAYS: Record<string, [number, number]> = { KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1] };
const steerByKeys = () => push(...[...keys].reduce<[number, number]>(([x, z], k) => [x + WAYS[k][0], z + WAYS[k][1]], [0, 0]));

addEventListener('keydown', (e) => {
  if (pad.hidden || (e.target as HTMLElement).closest('input')) return;
  if (WAYS[e.code]) {
    e.preventDefault();
    keys.add(e.code);
    return steerByKeys();
  }
  const shot = ({ Space: 'safe', KeyJ: 'safe', KeyK: 'low', KeyL: 'ring' } as Record<string, Shot>)[e.code];
  if (!shot || e.repeat || (e.code === 'Space' && (e.target as HTMLElement).closest('button'))) return;
  e.preventDefault();
  press(shot, touchedAt(e));
});
addEventListener('keyup', (e) => { if (keys.delete(e.code)) steerByKeys(); });
addEventListener('blur', () => { keys.clear(); letGo(); });

/** Tells the server where this player stands, about 12 times a second while moving. */
function tellPosition() {
  const now = performance.now(), at = view.spot;
  if (!room || !latest || latest.state.phase === 'waiting' || latest.state.phase === 'over' || now - toldAt < 80 || apart(at, told) < 0.02) return;
  told = at;
  toldAt = now;
  room.send('move', at);
}
// --- Menus ---

addEventListener('click', unlockAudio);

// Any tap on a phone goes full screen. iPhones only allow that from the home screen, so there this does nothing.
addEventListener('click', async (e) => {
  const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  // Sharing and installing need the tap for themselves.
  if (!matchMedia('(pointer: coarse)').matches || installed || document.fullscreenElement || (e.target as HTMLElement).closest('#share, #install, input')) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch { /* not supported here */ }
});

let afterLesson: (() => void) | null = null;

/** The guide: a short explanation, then four balls to try. Shown by itself before a player's first match. */
function openGuide(then: (() => void) | null) {
  afterLesson = then;
  showMenu();
  show('menu', false);
  view.besideMenu(false);
  for (const id of ['lesson', 'actions', 'pad']) show(id, true);
  $('lessonExit').textContent = 'Skip';
  $('actions').classList.add('guided');
  show('lessonPlay', false);
  lesson = new Lesson(view, (step, text, shot) => {
    $('lessonStep').textContent = step;
    $('lessonText').textContent = text;
    for (const b of actions) b.classList.toggle('wanted', b.dataset.shot === shot);
    if (!step) {
      show('actions', false);
      show('pad', false);
      show('lessonPlay', true);
      $('lessonPlay').textContent = afterLesson ? 'Start the match' : 'Practice';
      $('lessonExit').textContent = 'Menu';
    }
  });
}

function endGuide(then: (() => void) | null) {
  localStorage.setItem(LEARNED, '1');
  actions.forEach((b) => b.classList.remove('wanted'));
  showMenu();
  then?.();
}
/** Everyone sees the guide once before they play. */
const guided = (play: () => void) => (localStorage.getItem(LEARNED) ? play() : openGuide(play));

$('learn').onclick = () => openGuide(null);
$('lessonPlay').onclick = () => endGuide(afterLesson ?? (() => startMatch(true)));
$('lessonExit').onclick = () => endGuide($('lessonExit').textContent === 'Skip' ? afterLesson : null);

// Your player: one row for each thing to choose.
const PARTS: [keyof Look, string][] = [['head', 'Headdress'], ['cloth', 'Clothing'], ['paint', 'Body paint'], ['skin', 'Skin']];
for (const [part, name] of PARTS) {
  const row = document.createElement('div'), value = document.createElement('span');
  row.className = 'choice';
  value.setAttribute('role', 'status');
  const label = () => { value.innerHTML = `<small>${name}</small>${WARDROBE[part][myLook[part]]}`; };
  const step = (by: number, sign: string, says: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = sign;
    b.ariaLabel = `${says} ${name.toLowerCase()}`;
    b.onclick = () => {
      const all = WARDROBE[part].length;
      myLook = { ...myLook, [part]: (myLook[part] + by + all) % all };
      localStorage.setItem(LOOK, JSON.stringify(myLook));
      label();
      view.dress(myLook, TRAINER);
    };
    return b;
  };
  label();
  row.append(step(-1, '‹', 'Previous'), value, step(1, '›', 'Next'));
  $('player').append(row);
}
view.dress(myLook, TRAINER);
$('playerOpen').onclick = () => openScreen('player');
function startMatch(alone: boolean) {
  void enter(client.create('pok', { practice: alone, time: chosenTime(), place: chosenPlace(), look: myLook }), 'Could not reach the game server. Check your connection and try again.');
}
function openSetup(alone: boolean) {
  practice = alone;
  $('setupTitle').textContent = alone ? 'Practice' : 'Create a match';
  $('start').textContent = alone ? 'Start practice' : 'Create match';
  openScreen('setup');
}
$('create').onclick = () => openSetup(false);
$('practice').onclick = () => openSetup(true);
$('joinOpen').onclick = () => { openScreen('join'); $('code').focus(); };
document.querySelectorAll<HTMLElement>('.back').forEach((b) => { b.onclick = () => openScreen('home'); });
$('setup').onchange = () => { view.setTime(chosenTime()); void view.setPlace(chosenPlace()); };
$('setup').onsubmit = (e) => {
  e.preventDefault();
  guided(() => startMatch(practice));
};
const joinMatch = (code: string) => enter(client.joinById(code, { look: myLook }), 'No open match with that code. Check it with your rival.');
$('join').onsubmit = (e) => {
  e.preventDefault();
  const code = $<HTMLInputElement>('code').value.toUpperCase();
  guided(() => {
    openScreen('join');
    void joinMatch(code);
  });
};
const leave = () => {
  const r = room;
  showMenu();
  void r?.leave();
};
$('leave').onclick = leave;
$('leaveNow').onclick = leave; // its form also closes the question

// The phone's back button and back swipe move inside the game. Two spare steps in the browser's history catch them;
// browsers skip steps that were not made by a touch, so each touch tops them up.
const spare = () => (history.state as { spare?: number } | null)?.spare ?? 0;
addEventListener('pointerup', () => { for (let n = spare(); n < 2;) history.pushState({ spare: ++n }, ''); }, true);
let leaving = false;
addEventListener('popstate', () => {
  if (leaving) return;
  const open = document.querySelector<HTMLDialogElement>('dialog[open]');
  if (open) open.close();
  // A swipe can slip in while playing, so a real match asks first.
  else if (room && !latest?.practice && $('lobby').hidden && $('result').hidden) $<HTMLDialogElement>('leaveAsk').showModal();
  else if (room || lesson) leave();
  else if (screenName !== 'home') openScreen('home');
  else {
    $('error').textContent = 'Go back once more to leave the game.';
    if (!spare()) return;
    leaving = true; // use up the spare step, so the next one really leaves
    history.go(-spare());
    setTimeout(() => { leaving = false; }, 300);
  }
});
$('quit').onclick = leave;
$('rematch').onclick = () => room?.send('rematch');
$('sound').onclick = () => {
  const on = $('sound').getAttribute('aria-pressed') !== 'true';
  $('sound').setAttribute('aria-pressed', String(on));
  setSound(on);
};
// Suggest the time of day it is now; the player can pick another before the match.
const hour = new Date().getHours();
const suggested: Time = hour < 6 || hour >= 19 ? 'night' : hour >= 17 ? 'evening' : 'day';
document.querySelector<HTMLInputElement>(`input[value=${suggested}]`)!.checked = true;
view.setTime(suggested, true);
view.besideMenu(true);
$('share').onclick = async () => {
  const url = inviteLink;
  try {
    if (navigator.share) await navigator.share({ title: 'Pok ta Pok', text: `Play me at Pok ta Pok. Room code ${room!.roomId}`, url });
    else {
      await navigator.clipboard.writeText(url);
      $('shareNote').textContent = 'Link copied. The match starts when they join.';
    }
  } catch (e) {
    // Sharing needs https on phones; closing the share sheet is not a failure.
    if ((e as Error).name !== 'AbortError') $('shareNote').textContent = `Send them this link: ${url}`;
  }
};

if (import.meta.env.PROD) navigator.serviceWorker?.register('/sw.js').catch(() => {}); // only exists on secure addresses

// Android and desktop browsers offer to install on secure (https) addresses; iPhones only by hand from the Share menu.
type InstallPrompt = Event & { prompt(): Promise<unknown> };
let installPrompt: InstallPrompt | undefined;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPrompt;
  show('install', true);
});
addEventListener('appinstalled', () => show('install', false));
if ((navigator as Navigator & { standalone?: boolean }).standalone === false) show('install', true); // only iPhones and iPads have this
$('install').onclick = async () => {
  if (!installPrompt) return $<HTMLDialogElement>('installHelp').showModal();
  await installPrompt.prompt();
  installPrompt = undefined; // a prompt works once
  show('install', false);
};

const invited = new URLSearchParams(location.search).get('room');
if (invited) {
  openScreen('join');
  const code = $<HTMLInputElement>('code').value = invited.slice(0, 5).toUpperCase();
  history.replaceState(null, '', '/'); // so that a reload does not join again
  void joinMatch(code); // someone who scanned the code wants to play, not to press Join
}
const token = sessionStorage.getItem(TOKEN);
if (token && !invited) void enter(client.reconnect(token), 'That match has ended.');

// Add ?stats to the address to see how fast this device is drawing.
function showStats() {
  const box = document.createElement('p');
  box.id = 'stats';
  document.body.append(box);
  let last = performance.now(), since = last, frames = 0, worst = 0;
  const tick = () => {
    requestAnimationFrame(tick);
    const now = performance.now();
    frames++;
    worst = Math.max(worst, now - last);
    last = now;
    if (now - since < 1000) return;
    const text = `${Math.round((frames * 1000) / (now - since))} fps, slowest ${Math.round(worst)} ms\n${view.quality}\n`;
    box.textContent = text + 'lag –';
    room?.ping((ms) => { box.textContent = `${text}lag ${Math.round(ms)} ms`; });
    since = now;
    frames = worst = 0;
  };
  tick();
}
if (new URLSearchParams(location.search).has('stats')) showStats();

/** In the guide, a hand shows the move: it drags the stick towards the circle, then taps the button. */
function showThumb() {
  const hand = $('hand'), wanted = actions.find((b) => b.classList.contains('wanted'));
  const run = view.far > REACH, target = run ? base : wanted;
  const visible = !!lesson && due !== null && !!target && !(run && thumb !== null);
  show('hand', visible);
  if (!visible) return;
  hand.className = run ? 'drag' : 'tap';
  const r = target!.getBoundingClientRect(), way = view.way;
  hand.style.left = `${r.x + r.width / 2}px`;
  hand.style.top = `${r.y + r.height / 2}px`;
  hand.style.setProperty('--x', `${way.x * 2.6}rem`);
  hand.style.setProperty('--y', `${-way.z * 2.6}rem`);
}

function frame() {
  requestAnimationFrame(frame);
  const now = lesson ? lesson.tick() : serverNow();
  view.render(now);
  tellPosition();
  const state = latest?.state;
  const f = state?.phase === 'rally' ? state.flight : null;
  const mine = f && receiver(f) === latest!.you && now >= seenAt(f) && swungAt !== f.start;
  due = lesson ? lesson.due(now) : mine ? f.start + f.dur - now : null;
  useEarly();
  cueButtons();
  showThumb();
  drums(state?.phase === 'rally' || state?.phase === 'point', Math.min(1, (state?.rally ?? 0) / 12));
}
void view.ready.then(() => requestAnimationFrame(frame));
