import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Match } from '../server/match.ts';
import { BASE_Z, CLOSE, GOOD_MS, HIP_Y, MAX_LAG_MS, OK_MS, REACH, RING_AT, RING_CHARGE, RING_MS, RING_X, RING_Y, RUN_SPEED, WIN_SCORE, ballAt, landing, other, receiver, resolveSwing, sideOf, type Flight, type Player } from '../shared/rules.ts';

function rally() {
  const m = new Match();
  m.state.online = [true, true];
  m.start(0);
  assert.equal(m.tick(100), false);
  assert.equal(m.tick(5000), true);
  assert.equal(m.state.phase, 'rally');
  const f = m.state.flight!;
  m.pos[other(f.from)] = landing(f);
  return { m, due: f.start + f.dur, to: other(f.from) };
}

test('better timing gives a faster ball, and bold shots need good timing', () => {
  const dur = (shot: 'safe' | 'low', err: number) => (resolveSwing(shot, err, 0) as { dur: number }).dur;
  assert.ok(dur('safe', 0) < dur('safe', 180) && dur('safe', 180) < dur('safe', -280));
  assert.ok(dur('low', 0) < dur('safe', 0));
  assert.equal(resolveSwing('low', 270, 0).type, 'fault');
  assert.equal(resolveSwing('safe', OK_MS + 1, 0).type, 'miss');
  assert.equal(resolveSwing('safe', NaN, 0).type, 'miss');
});

test('a hit sends the ball back', () => {
  const { m, due, to } = rally();
  assert.equal(m.swing(to, due + 20, 'safe', due + 90), true);
  assert.equal(m.state.flight!.from, to);
  assert.equal(m.state.flight!.start, due + 20);
  assert.deepEqual(m.state.score, [0, 0]);
});

test('an early tap meets the ball when it arrives', () => {
  const { m, due, to } = rally();
  m.swing(to, due - 120, 'safe', due - 100);
  assert.equal(m.state.flight!.start, due);
});

test('a player must run to the ball, no faster than a person can', () => {
  const { m, due, to } = rally();
  const { x, z } = m.pos[to];
  m.pos[to] = { x: x + (x > 0 ? -1 : 1) * (REACH + 0.6), z };
  assert.equal(m.swing(to, due, 'safe', due), false);
  assert.equal(m.state.phase, 'rally', 'reaching from too far costs nothing yet');
  m.pos[to] = { x: 3, z };
  m.move(to, { x: 3, z }, due);
  m.move(to, { x: -3, z }, due + 100);
  assert.ok(m.pos[to].x > 3 - RUN_SPEED * 0.2, 'no jumping across the court');
  assert.equal(resolveSwing('ring', 20, 0, CLOSE).type, 'ring');
  assert.equal((resolveSwing('ring', 270, 0) as { shot: string }).shot, 'clang');
  for (const shot of ['safe', 'low'] as const) for (const err of [-GOOD_MS, 0, GOOD_MS]) assert.equal(resolveSwing(shot, err, 0, REACH).type, 'return', 'a press while "Press now!" shows always works');
  assert.equal(resolveSwing('ring', RING_MS, 0, CLOSE).type, 'ring');
  assert.equal((resolveSwing('ring', RING_MS + 1, 0) as { shot: string }).shot, 'clang', 'the ring needs good timing');
  assert.equal((resolveSwing('ring', 0, 0, REACH) as { shot: string }).shot, 'clang', 'and a place by the ball');
});

test('the stick aims the ball', () => {
  for (const x of [-1, 1]) {
    const { m, due, to } = rally();
    m.swing(to, due, 'safe', due, { x, z: 1 });
    const f = m.state.flight!;
    assert.ok(f.x1 * x > 1.4 && f.z1 > BASE_Z);
  }
});

test('letting the ball pass costs one point, after the lag allowance', () => {
  const { m, due, to } = rally();
  assert.equal(m.tick(due + OK_MS + MAX_LAG_MS), false);
  assert.equal(m.tick(due + OK_MS + MAX_LAG_MS + 1), true);
  assert.equal(m.state.score[other(to)], 1);
  assert.equal(m.state.phase, 'point');
});

test('unbelievable, out-of-turn and far too early taps are ignored', () => {
  const { m, due, to } = rally();
  assert.equal(m.swing(other(to), due, 'safe', due), false);
  assert.equal(m.swing(to, due, 'ring', due - 1000), false);
  assert.equal(m.swing(to, due, 'ring', due + MAX_LAG_MS + 1), false);
  assert.equal(m.swing(to, NaN, 'ring', due), false);
  assert.equal(m.swing(to, due - 900, 'safe', due - 900), false);
  assert.equal(m.state.phase, 'rally');
});

test('the ring wins at once; a miss bounces back to the player who tried', () => {
  const a = rally();
  assert.equal(a.m.swing(a.to, a.due, 'ring', a.due), false, 'it must be earned first');
  a.m.state.charge[a.to] = RING_CHARGE;
  a.m.state.score = [2, 2];
  a.m.swing(a.to, a.due - 50, 'ring', a.due + 50);
  assert.equal(a.m.state.phase, 'over');
  assert.equal(a.m.state.winner, a.to);
  assert.deepEqual([a.m.state.score[a.to], a.m.state.score[other(a.to)]], [WIN_SCORE, 2], 'the ring fills the score');

  const b = rally();
  b.m.state.charge[b.to] = RING_CHARGE;
  b.m.swing(b.to, b.due + 270, 'ring', b.due + 280);
  assert.equal(b.m.state.phase, 'rally');
  assert.equal(b.m.state.flight!.shot, 'clang');
  assert.equal(b.m.state.charge[b.to], 0, 'a try uses it up');
  const back = b.m.state.flight!, land = back.start + back.dur;
  assert.equal(receiver(back), b.to);
  b.m.pos[0] = b.m.pos[1] = landing(back);
  assert.equal(b.m.swing(other(b.to), land, 'safe', land), false, 'the rival cannot take the rebound');
  assert.equal(b.m.swing(b.to, land, 'safe', land), true);
  assert.equal(receiver(b.m.state.flight!), other(b.to));

  const c = rally();
  c.m.state.charge[c.to] = RING_CHARGE;
  c.m.swing(c.to, c.due + 270, 'ring', c.due + 280);
  c.m.tick(c.m.state.flight!.start + c.m.state.flight!.dur + OK_MS + MAX_LAG_MS + 1);
  assert.equal(c.m.state.score[other(c.to)], 1, 'letting the rebound go costs the point');
});

test(`first to ${WIN_SCORE} wins and scoring then stops`, () => {
  const m = new Match();
  m.state.online = [true, true];
  m.start(0);
  let now = 0;
  while (m.state.phase !== 'over' && now < 1e6) {
    m.tick((now += 50));
    const f = m.state.flight;
    if (f?.from === 1 && now >= f.start + f.dur) m.pos[0] = landing(f);
    if (f?.from === 1 && now >= f.start + f.dur) m.swing(0, now, 'safe', now);
  }
  assert.deepEqual(m.state.score, [WIN_SCORE, 0]);
  assert.equal(m.state.winner, 0);
  assert.equal(m.tick(now + 1e5), false);
});

test('no serve while a player is disconnected; leaving forfeits', () => {
  const m = new Match();
  m.state.online = [true, false];
  m.start(0);
  assert.equal(m.tick(60_000), false);
  m.forfeit(1);
  assert.equal(m.state.winner, 0);
});

test('every ball path joins the two players without jumps, and ring shots pass through the ring', () => {
  for (const shot of ['safe', 'low', 'ring', 'clang'] as const) for (const from of [0, 1] as Player[]) {
    const f: Flight = { from, by: from, to: other(from), shot, x0: 1, z0: 7, x1: -2, z1: 9.5, side: 1, start: 0, dur: shot === 'clang' ? 3300 : 2200 };
    const dir = from === 0 ? 1 : -1;
    assert.deepEqual(ballAt(f, 0), [1, HIP_Y, dir * 7]);
    if (shot !== 'ring') ballAt(f, 1).forEach((v, i) => assert.ok(Math.abs(v - [-2, HIP_Y, dir * (shot === 'clang' ? 9.5 : -9.5)][i]) < 1e-9));
    for (let u = 0; u < 1; u += 0.001) {
      if (shot === 'clang') assert.ok(ballAt(f, u)[2] * dir > 0.3, 'a missed ring shot never gets past the ring');
      const a = ballAt(f, u), b = ballAt(f, u + 0.001);
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.06, `${shot} jumps at ${u}`);
      assert.ok(a[1] > 0.15, `${shot} goes underground at ${u}`);
    }
  }
  const [x, y, z] = ballAt({ from: 0, by: 0, to: 1, shot: 'ring', x0: 1, z0: BASE_Z, x1: 0, z1: BASE_Z, side: 1, start: 0, dur: 1500 }, RING_AT);
  assert.ok(Math.abs(x - RING_X) < 1e-9 && Math.abs(y - RING_Y) < 1e-9 && Math.abs(z) < 1e-9);
});

test('the ball falls with real gravity, bounces once, and always leaves time to react', () => {
  for (const [dur, tallest] of [[2900, 4.8], [1615, 2]]) {
    const f: Flight = { from: 0, by: 0, to: 1, shot: 'safe', x0: 0, z0: BASE_Z, x1: 0, z1: BASE_Z, side: 1, start: 0, dur };
    const y = (ms: number) => ballAt(f, ms / dur)[1];
    let bounces = 0;
    for (let ms = 20; ms < dur - 20; ms += 10) {
      const pull = (y(ms - 10) - 2 * y(ms) + y(ms + 10)) / 0.01 ** 2;
      if (pull > 0) { if (y(ms) < 0.35 && y(ms) <= y(ms - 10) && y(ms) <= y(ms + 10)) bounces++; } else assert.ok(Math.abs(pull + 9.8) < 0.1, `gravity ${pull}`);
      assert.ok(y(ms) < tallest);
    }
    assert.equal(bounces, 1);
  }
  const flights = [0, 5, 10, 99].map((n) => (resolveSwing('safe', 0, n) as { dur: number }).dur);
  assert.ok(flights[0] > flights[1] && flights[1] > flights[2] && flights[2] === flights[3], 'a rally gets quicker, up to a limit');
  for (const shot of ['safe', 'low'] as const) assert.ok((resolveSwing(shot, 0, 99) as { dur: number }).dur >= 1600);
});

test('2v2: the nearest partner is asked, either may hit, and everyone gets to serve', () => {
  const m = new Match(4);
  m.state.online = [true, true, true, true];
  m.start(0);
  const servers = new Set<number>();
  let now = 0;
  while (m.state.phase !== 'over') {
    m.tick((now += 50));
    const f = m.state.flight;
    if (m.state.phase !== 'rally' || !f) continue;
    servers.add(f.by);
    const side = receiver(f), land = landing(f), far = (seat: number) => Math.hypot(m.pos[seat].x - land.x, m.pos[seat].z - land.z);
    assert.equal(sideOf(f.to), side);
    assert.ok(far(f.to) <= far((f.to + 2) % 4), 'the nearest one is asked');
    now = f.start + f.dur;
    if (m.state.rally < 2) {
      const partner = (f.to + 2) % 4;
      m.pos[partner] = land;
      assert.equal(m.swing(f.by, now, 'safe', now), false, 'the team that hit it cannot hit again');
      assert.equal(m.swing(partner, now, 'safe', now), true, 'the partner may take it instead');
      assert.equal(m.state.flight!.by, partner);
    } else now += OK_MS + MAX_LAG_MS;
  }
  assert.equal(Math.max(...m.state.score), WIN_SCORE);
  assert.equal(servers.size, 4);
});
