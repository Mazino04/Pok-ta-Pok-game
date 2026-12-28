import { createSocket } from 'node:dgram';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Room, Server, matchMaker, type Client } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import express from 'express';
import { PLACES, apart, cleanLook, hipSpot, homeOf, receiver, sideOf, trainerLook, type Look, type Place, type Seat, type Shot, type Spot, type Time } from '../shared/rules.ts';
import { Match } from './match.ts';

const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O: easy to misread
const RECONNECT_S = 20;
const RECONNECT_WAITING_S = 300; // the host leaves the browser to send the code to a friend

const TRAINER_SPEED = 3.9;

/** A pair of numbers from a phone, or undefined for anything else. */
const spot = (v: unknown): Spot | undefined => {
  const { x, z } = (v ?? {}) as Partial<Spot>;
  return Number.isFinite(x) && Number.isFinite(z) ? { x: x!, z: z! } : undefined;
};
const newCode = () => Array.from({ length: 5 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');

class PokRoom extends Room {
  maxClients = 2;
  maxMessagesPerSecond = 60; // about 12 moves a second, with room for a burst after a stall
  match = new Match();
  /** Who sits where: a player's session, a trainer ('bot') or nobody. */
  seats: (string | null)[] = [null, null];
  looks: Look[] = [];
  practice = false;
  /** Starts a 2v2, and is the first who joined. */
  host = '';
  time: Time = 'day';
  place: Place = 'castillo';
  botSwing: { seat: Seat; at: number; shot: Shot } | null = null;

  async onCreate(options?: { practice?: unknown; time?: unknown; place?: unknown; teams?: unknown }) {
    let code = newCode();
    while ((await matchMaker.query({ roomId: code })).length) code = newCode();
    this.roomId = code;

    if (options?.time === 'evening' || options?.time === 'night') this.time = options.time;
    if (typeof options?.place === 'string' && Object.hasOwn(PLACES, options.place)) this.place = options.place as Place;
    if (options?.teams === true) {
      this.match = new Match(4);
      this.maxClients = 4;
      this.seats = [null, null, null, null];
    }
    this.looks = this.seats.map((_, seat) => trainerLook(seat));
    if (options?.practice === true) {
      this.practice = true;
      this.maxClients = 1;
      for (let seat = 1; seat < this.match.size; seat++) this.giveToTrainer(seat);
    }

    this.onMessage('sync', () => Date.now());
    this.onMessage('swing', (client, m: { t?: unknown; shot?: unknown; at?: unknown; aim?: unknown } | null) => {
      const shot = m?.shot;
      if (typeof m?.t !== 'number' || (shot !== 'safe' && shot !== 'low' && shot !== 'ring')) return;
      const seat = this.seat(client), at = spot(m.at);
      if (at) this.match.move(seat, at, Date.now());
      if (this.match.swing(seat, m.t, shot, Date.now(), spot(m.aim))) this.publish();
    });
    this.onMessage('move', (client, m: unknown) => {
      const at = spot(m);
      if (at) this.moved(this.seat(client), at);
    });
    this.onMessage('rematch', (client) => {
      const { state } = this.match;
      if (state.phase !== 'over' || this.seats.includes(null)) return;
      state.rematch[this.seat(client)] = true;
      this.startAgain();
      this.publish();
    });
    // 2v2: change places before the match, then the host starts it. Trainers fill empty places.
    this.onMessage('place', (client, to: unknown) => {
      const { state } = this.match, from = this.seat(client);
      if (state.phase !== 'waiting' || !Number.isInteger(to) || (to as Seat) < 0 || (to as Seat) >= this.seats.length || this.seats.length < 4) return;
      for (const all of [this.seats, this.looks, state.online] as unknown[][]) [all[from], all[to as Seat]] = [all[to as Seat], all[from]];
      this.publish();
    });
    this.onMessage('begin', (client) => {
      if (this.match.state.phase !== 'waiting' || this.seats.length < 4 || client.sessionId !== this.host) return;
      this.seats.forEach((who, seat) => { if (!who) this.giveToTrainer(seat); });
      this.match.start(Date.now());
      this.publish();
    });
    this.setTimestep(() => this.tick(), 50);
  }

  onJoin(client: Client, options?: { look?: unknown }) {
    // Someone who scans the code during a 2v2 takes over from a trainer.
    const free = this.seats.indexOf(null), seat = free < 0 ? this.seats.indexOf('bot') : free;
    this.host ||= client.sessionId;
    this.seats[seat] = client.sessionId;
    this.looks[seat] = cleanLook(options?.look);
    this.match.state.online[seat] = true;
    if (this.match.state.phase === 'waiting' && (this.practice || (this.seats.length === 2 && !this.seats.includes(null)))) this.match.start(Date.now());
    this.publish();
  }

  onDrop(client: Client) {
    this.match.state.online[this.seat(client)] = false;
    this.publish();
    this.allowReconnection(client, this.match.state.phase === 'waiting' ? RECONNECT_WAITING_S : RECONNECT_S);
  }

  onReconnect(client: Client) {
    this.match.state.online[this.seat(client)] = true;
    this.publish();
  }

  onLeave(client: Client) {
    const seat = this.seat(client);
    if (this.host === client.sessionId) this.host = this.seats.find((who) => who && who !== 'bot' && who !== client.sessionId) ?? '';
    if (this.seats.length === 4 && this.match.state.phase !== 'waiting') {
      // Three people can play on: a trainer takes the empty place.
      this.giveToTrainer(seat);
      if (this.match.state.phase === 'over') this.startAgain();
    } else {
      this.seats[seat] = null;
      this.match.state.online[seat] = false;
      this.match.forfeit(sideOf(seat));
    }
    this.publish();
  }

  seat(client: Client): Seat { return this.seats.indexOf(client.sessionId); }

  giveToTrainer(seat: Seat) {
    this.seats[seat] = 'bot';
    this.looks[seat] = trainerLook(seat);
    this.match.state.online[seat] = true;
  }

  /** Plays again once every person wants to. */
  startAgain() {
    const { rematch } = this.match.state;
    if (rematch.includes(true) && this.seats.every((who, seat) => who === 'bot' || rematch[seat])) this.match.start(Date.now());
  }

  publish() {
    const { state } = this.match;
    this.botSwing = null;
    if (state.phase === 'rally' && state.flight && state.flight.shot !== 'ring' && this.seats[state.flight.to] === 'bot') {
      // Roughly bell-shaped error that grows as the rally speeds up.
      const wobble = (Math.random() + Math.random() + Math.random() - 1.5) * (240 + state.rally * 16);
      this.botSwing = { seat: state.flight.to, at: state.flight.start + state.flight.dur + wobble, shot: Math.random() < 0.3 ? 'low' : 'safe' };
    }
    for (const client of this.clients) {
      const seats = this.seats.map((who) => (who === null ? 'open' : who === 'bot' ? 'trainer' : 'player'));
      client.send('state', { you: this.seat(client), state, seats, host: client.sessionId === this.host, practice: this.practice, time: this.time, place: this.place, looks: this.looks, pos: this.match.pos });
    }
  }

  moved(seat: Seat, to: Spot) {
    this.match.move(seat, to, Date.now());
    for (const client of this.clients) if (this.seat(client) !== seat) client.send('move', [seat, this.match.pos[seat]]);
  }

  /** A trainer runs to the ball after a moment's thought, then back to their place. */
  runTrainer(seat: Seat, now: number) {
    const { state: { phase, flight: f }, pos: { [seat]: at }, size } = this.match;
    if (phase === 'over' || (f?.by === seat && now < f.start)) return;
    const chasing = phase === 'rally' && !!f && f.to === seat && receiver(f) === sideOf(seat);
    if (chasing && now < f.start + 250) return;
    const to = chasing ? hipSpot(sideOf(seat), f) : homeOf(seat, size), distance = apart(at, to), step = (TRAINER_SPEED * 50) / 1000;
    if (distance < 0.02) return;
    const part = Math.min(1, step / distance);
    this.moved(seat, { x: at.x + (to.x - at.x) * part, z: at.z + (to.z - at.z) * part });
  }

  tick() {
    const now = Date.now();
    this.seats.forEach((who, seat) => { if (who === 'bot') this.runTrainer(seat, now); });
    const bot = this.botSwing;
    if (bot && now >= bot.at) {
      this.botSwing = null;
      // Mostly plays the ball away from where the rivals stand.
      const away = this.match.pos.reduce((sum, { x }, seat) => (sideOf(seat) === sideOf(bot.seat) ? sum : sum + x), 0) > 0 ? -1 : 1, aim = Math.random() < 0.6 ? { x: away * (0.4 + Math.random() * 0.6), z: Math.random() * 2 - 1 } : undefined;
      if (this.match.swing(bot.seat, bot.at, bot.shot, now, aim)) this.publish();
    }
    if (this.match.tick(now)) this.publish();
  }
}

const port = Number(process.env.PORT) || 2567;
const dist = fileURLToPath(new URL('../dist', import.meta.url));
/** This computer's address on its main network. Nothing is sent: aiming a socket outwards is enough to learn it. */
const lanAddress = () => new Promise<string>((done) => {
  const s = createSocket('udp4');
  s.on('error', () => { s.close(); done(''); });
  s.connect(9, '192.0.2.1', () => { done(s.address().address); s.close(); });
});
const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ maxPayload: 4096 }),
  express: (app) => {
    app.use(express.static(dist));
    app.get('/address', async (_req, res) => { res.type('text').send(await lanAddress()); });
  },
});
server.define('pok', PokRoom);
await server.listen(port);

if (!existsSync(dist)) console.log('No built game found. Run "npm run build" first.');
console.log(`Pok ta Pok on this computer: http://localhost:${port}`);
for (const net of Object.values(networkInterfaces()).flat()) {
  if (net?.family === 'IPv4' && !net.internal) console.log(`On phones on the same Wi-Fi:  http://${net.address}:${port}`);
}
