import { createSocket } from 'node:dgram';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Room, Server, matchMaker, type Client } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import express from 'express';
import { HOME, PLACES, TRAINER, apart, cleanLook, hipSpot, other, receiver, type Look, type Place, type Player, type Shot, type Spot, type Time } from '../shared/rules.ts';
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
  seats: [string | null, string | null] = [null, null];
  practice = false;
  looks: [Look, Look] = [cleanLook(null), TRAINER];
  time: Time = 'day';
  place: Place = 'castillo';
  botSwing: { at: number; shot: Shot } | null = null;

  async onCreate(options?: { practice?: unknown; time?: unknown; place?: unknown }) {
    let code = newCode();
    while ((await matchMaker.query({ roomId: code })).length) code = newCode();
    this.roomId = code;

    if (options?.time === 'evening' || options?.time === 'night') this.time = options.time;
    if (typeof options?.place === 'string' && Object.hasOwn(PLACES, options.place)) this.place = options.place as Place;
    if (options?.practice === true) {
      this.practice = true;
      this.maxClients = 1;
      this.seats[1] = 'bot';
      this.match.state.online[1] = true;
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
      if (state.phase !== 'over' || !this.seats[0] || !this.seats[1]) return;
      state.rematch[this.seat(client)] = true;
      if (this.practice || (state.rematch[0] && state.rematch[1])) this.match.start(Date.now());
      this.publish();
    });
    this.setTimestep(() => this.tick(), 50);
  }

  onJoin(client: Client, options?: { look?: unknown }) {
    const seat: Player = this.seats[0] === null ? 0 : 1;
    this.seats[seat] = client.sessionId;
    this.looks[seat] = cleanLook(options?.look);
    this.match.state.online[seat] = true;
    if (this.seats[0] && this.seats[1]) this.match.start(Date.now());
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
    this.seats[seat] = null;
    this.match.state.online[seat] = false;
    this.match.forfeit(seat);
    this.publish();
  }

  seat(client: Client): Player {
    return this.seats[0] === client.sessionId ? 0 : 1;
  }

  publish() {
    const { state } = this.match;
    this.botSwing = null;
    if (this.practice && state.phase === 'rally' && state.flight && receiver(state.flight) === 1) {
      // Roughly bell-shaped error that grows as the rally speeds up.
      const wobble = (Math.random() + Math.random() + Math.random() - 1.5) * (240 + state.rally * 16);
      this.botSwing = { at: state.flight.start + state.flight.dur + wobble, shot: Math.random() < 0.3 ? 'low' : 'safe' };
    }
    for (const client of this.clients) {
      const you = this.seat(client);
      client.send('state', { you, state, opponentHere: this.seats[other(you)] !== null, practice: this.practice, time: this.time, place: this.place, looks: this.looks, pos: this.match.pos });
    }
  }

  moved(seat: Player, to: Spot) {
    this.match.move(seat, to, Date.now());
    for (const client of this.clients) if (this.seat(client) !== seat) client.send('move', this.match.pos[seat]);
  }

  /** The trainer runs to the ball after a moment's thought, then back to the middle. */
  runTrainer(now: number) {
    const { state: { phase, flight: f }, pos: [, at] } = this.match;
    if (phase === 'over' || (f?.from === 1 && now < f.start)) return;
    const chasing = phase === 'rally' && !!f && receiver(f) === 1;
    if (chasing && now < f.start + 250) return;
    const to = chasing ? hipSpot(1, f) : HOME, distance = apart(at, to), step = (TRAINER_SPEED * 50) / 1000;
    if (distance < 0.02) return;
    const part = Math.min(1, step / distance);
    this.moved(1, { x: at.x + (to.x - at.x) * part, z: at.z + (to.z - at.z) * part });
  }

  tick() {
    const now = Date.now();
    if (this.practice) this.runTrainer(now);
    const bot = this.botSwing;
    if (bot && now >= bot.at) {
      this.botSwing = null;
      // Mostly plays the ball away from where the rival stands.
      const away = this.match.pos[0].x > 0 ? -1 : 1, aim = Math.random() < 0.6 ? { x: away * (0.4 + Math.random() * 0.6), z: Math.random() * 2 - 1 } : undefined;
      if (this.match.swing(1, bot.at, bot.shot, now, aim)) this.publish();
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
