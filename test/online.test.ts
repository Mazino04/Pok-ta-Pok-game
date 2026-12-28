import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client, type Room } from '@colyseus/sdk';
import { RING_CHARGE, cleanLook, landing, other, type Look, type Player, type Shot, type State, type Time } from '../shared/rules.ts';

const PORT = '25671';
const server = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
before(() => new Promise<void>((ok) => { server.stdout.on('data', (d) => { if (String(d).includes('localhost')) ok(); }); }), { timeout: 15_000 });
after(() => { server.kill(); });

type Update = { you: Player; state: State; opponentHere: boolean; time: Time; place: string; looks: [Look, Look] };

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
      if (u.state.phase === 'rally' && f && f.from !== u.you) {
        const t = f.start + f.dur;
        setTimeout(() => room.send('swing', { t, shot: this.shot === 'ring' && u.state.charge[u.you] < RING_CHARGE ? 'safe' : this.shot, at: landing(f) }), t - Date.now());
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
  await a.until('rival shown offline', (u) => !u.state.online[other(u.you)]);
  await a.until('rival back', (u) => u.state.online[other(u.you)]);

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
  await a.until('win by forfeit', (u) => u.state.phase === 'over' && u.state.winner === u.you && !u.opponentHere);
  await a.room.leave();
});
