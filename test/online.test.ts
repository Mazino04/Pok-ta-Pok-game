import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client, type Room } from '@colyseus/sdk';
import { RING_CHARGE, cleanLook, landing, sideOf, type Look, type Shot, type State, type Time } from '../shared/rules.ts';

const PORT = '25671';
const server = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
before(() => new Promise<void>((ok) => { server.stdout.on('data', (d) => { if (String(d).includes('localhost')) ok(); }); }), { timeout: 15_000 });
after(() => { server.kill(); });

type Update = { you: number; state: State; seats: string[]; host: boolean; time: Time; place: string; looks: Look[]; pos: { x: number; z: number }[] };

/** Plays the given shot with perfect timing every time the ball arrives. */
class Tester {
  shot: Shot = 'safe';
  last!: Update;
  room: Room;
  constructor(room: Room) {
    this.room = room;
    room.reconnection.minUptime = 0;
    room.onMessage('state', (u: Update) => {
      this.last = u;
      const f = u.state.flight;
      if (u.state.phase === 'rally' && f && f.to === u.you) {
        const t = f.start + f.dur;
        setTimeout(() => room.send('swing', { t, shot: this.shot === 'ring' && u.state.charge[sideOf(u.you)] < RING_CHARGE ? 'safe' : this.shot, at: landing(f) }), t - Date.now());
      }
    });
  }
  async until(what: string, ok: (u: Update) => boolean) {
    for (let i = 0; i < 2500; i++, await sleep(15)) if (this.last && ok(this.last)) return;
    assert.fail(`timed out waiting for: ${what}; last state ${JSON.stringify(this.last)}`);
  }
}

test('two players: join by code, rally, lost connection, ring win, rematch, leaving', { timeout: 75_000 }, async () => {
  const client = new Client(`http://localhost:${PORT}`);
  const a = new Tester(await client.create('pok', { time: 'night', place: 'caracol', look: { head: 1, cloth: 3, paint: 2, skin: 0 } }));
  assert.match(a.room.roomId, /^[A-Z]{5}$/);
  await a.until('waiting for a rival', (u) => u.state.phase === 'waiting');
  const b = new Tester(await client.joinById(a.room.roomId, { look: { head: 99, cloth: 'x', paint: -1, skin: 1.5 } }));
  await assert.rejects(client.joinById(a.room.roomId), 'a third player must be refused');

  await b.until('the first update', () => true);
  assert.deepEqual([a.last.time, b.last.time], ['night', 'night'], 'both see the court the host chose');
  assert.deepEqual([a.last.place, b.last.place], ['caracol', 'caracol']);
  assert.deepEqual(b.last.looks, [{ head: 1, cloth: 3, paint: 2, skin: 0 }, cleanLook(null)], 'the rival sees my look; an impossible one becomes the default');

  await a.until('a rally of 4', (u) => u.state.rally >= 4);
  assert.notEqual(a.last.you, b.last.you);

  b.room.connection.close();
  await a.until('rival shown offline', (u) => !u.state.online[1 - u.you]);
  await a.until('rival back', (u) => u.state.online[1 - u.you]);

  a.shot = 'ring';
  await b.until('ring win', (u) => u.state.phase === 'over');
  assert.equal(b.last.state.event.type, 'ring');
  assert.equal(b.last.state.winner, a.last.you);

  a.room.send('swing', { t: 'x', shot: 'nope' }); // junk must not crash the room
  a.room.send('rematch');
  await sleep(200);
  assert.equal(a.last.state.phase, 'over');
  b.room.send('rematch');
  await a.until('rematch', (u) => u.state.phase === 'point' && u.state.event.type === 'start');

  await b.room.leave();
  await a.until('win by forfeit', (u) => u.state.phase === 'over' && u.state.winner === u.you && u.seats.includes('open'));
  await a.room.leave();
});

test('2v2: scan in, change places, trainers fill in, and people can leave and join during play', { timeout: 60_000 }, async () => {
  const client = new Client(`http://localhost:${PORT}`), red = { head: 2, cloth: 3, paint: 0, skin: 1 };
  const a = new Tester(await client.create('pok', { teams: true, look: red }));
  await a.until('the lobby', () => true);
  assert.deepEqual(a.last.seats, ['player', 'open', 'open', 'open']);
  const b = new Tester(await client.joinById(a.room.roomId));
  await a.until('two in the lobby', (u) => u.seats[1] === 'player');
  assert.equal(a.last.state.phase, 'waiting', 'a 2v2 waits for the host');

  for (const junk of ['x', -1, 4, 1.5, null]) b.room.send('place', junk);
  a.room.send('place', 3);
  await a.until('a new place', (u) => u.you === 3);
  assert.deepEqual(a.last.looks[3], red, 'clothes move along');
  a.room.send('place', 2);
  await a.until('place 2', (u) => u.you === 2);

  b.room.send('begin');
  await sleep(200);
  assert.equal(a.last.state.phase, 'waiting', 'only the host starts');
  a.room.send('begin');
  await a.until('the match', (u) => u.state.phase === 'rally');
  assert.deepEqual(a.last.seats, ['trainer', 'player', 'player', 'trainer']);

  const c = new Tester(await client.joinById(a.room.roomId));
  await c.until('taking over from a trainer', (u) => u.seats[u.you] === 'player');
  assert.equal(c.last.you, 0);
  await b.room.leave();
  await a.until('a trainer instead of b', (u) => u.seats[1] === 'trainer');
  await a.until('the ball still flying', (u) => u.state.rally >= 2);
  await a.room.leave();
  await c.until('a new host', (u) => u.host);
  await c.room.leave();
});

test('2v2 practice starts at once with three trainers', async () => {
  const p = new Tester(await new Client(`http://localhost:${PORT}`).create('pok', { teams: true, practice: true }));
  await p.until('the start', (u) => u.state.phase === 'point');
  assert.deepEqual(p.last.seats, ['player', 'trainer', 'trainer', 'trainer']);
  await p.room.leave();
});
