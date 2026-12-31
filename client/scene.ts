import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BASE_Z, CLANG_AT, CLOSE, HIP_X, HIP_Y, OK_MS, PERFECT_MS, RADIUS, REACH, RING_X, RING_Y, apart, ballAt, hipSpot, landing, receiver, resolveSwing, seenAt, sideOf, type Flight, type Look, type Player, type Seat, type Shot, type Spot, type State } from '../shared/rules.ts';
import { Athlete, BODY, GRAB_MS, SWING_MS, TOSS_MS, type Mood } from './athlete.ts';
import { beatNow, crowdSound, gruntSound, hitSound, stepSound, stoneSound } from './audio.ts';
import { Gags } from './gags.ts';
import type { Gag } from './jokes.ts';
import { buildWorld } from './world.ts';
import type { Place, Time } from '../shared/rules.ts';

const CUE_MS = 900;
/** Picture quality, best first: sharpness, share of the grass blades, and size of the glow. The look stays the same; only fineness changes. */
const LEVELS = [
  { ratio: 3, grass: 1, glow: 1 }, { ratio: 2, grass: 1, glow: 0.5 }, { ratio: 1.6, grass: 0.75, glow: 0.5 }, { ratio: 1.3, grass: 0.6, glow: 0.5 },
  { ratio: 1, grass: 0.45, glow: 0.5 }, { ratio: 0.8, grass: 0.35, glow: 0.5 }, { ratio: 0.65, grass: 0.25, glow: 0 }]
  // On a phone's small screen nobody sees more than twice the sharpness, but it costs a lot of memory.
  .filter(({ ratio }) => ratio <= 2 || !matchMedia('(pointer: coarse)').matches)
  .filter(({ ratio }, i, all) => ratio <= devicePixelRatio || !all.some((l, j) => j > i && l.ratio >= devicePixelRatio));

/** Draws the match with the local player always at the near end of the court. */
export class View {
  #renderer: THREE.WebGLRenderer;
  #scene = new THREE.Scene();
  #camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  #composer: EffectComposer;
  #bloom: UnrealBloomPass;
  #world: ReturnType<typeof buildWorld>;
  #me = new Athlete(BASE_Z);
  #them = new Athlete(-BASE_Z);
  /** Everyone on court by seat. The partner and second rival are made while the menu loads. */
  #cast: Athlete[] = [this.#me, this.#them];
  #more: [partner: Athlete, rival: Athlete] | null = null;
  /** Marks the local player's feet when a partner stands beside them. */
  #mark: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  /** Where the ball is, and how flat it is pressed. The rubber inside it spins. */
  #ball = new THREE.Group();
  #rubber: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  #spin = new THREE.Vector3(); // radians a second about each axis
  #wasAt = new THREE.Vector3();
  #fall = 0; // how fast the ball came down in the last picture
  #squash = 0;
  #spot: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  #cue = new THREE.Group();
  #cueRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  #cueGoal: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;

  #you: Player = 0;
  #seat: Seat = 0;
  #flight: Flight | null = null;
  #loose: THREE.Vector3 | null = null;
  /** The ball on its way to the next server: from where it lay, rolling from `at` for `dur` ms, then held and tossed. */
  #serve: { by: Athlete; from: THREE.Vector3 | null; at: number; dur: number; tossed: THREE.Vector3 | null; struck: boolean } | null = null;
  #tapped = false; // the local player has gone for this ball
  #missed = false; // the player has already gone for a ball that got away
  #strike = 0;
  #stick: Spot = { x: 0, z: 0 };
  #clanged = false;
  #clock = 0; // the server's time at the last picture
  #rally = 0;
  /** Where the local player's hit is probably going, drawn until the server's answer arrives. */
  #guess: Flight | null = null;
  /** Someone else who has started to hit this ball. */
  #swinging: Athlete | null = null;
  #blendFrom = new THREE.Vector3();
  #blendAt = -1e9;
  #last = performance.now();
  #oddFrame = false;
  #started = false; // the first picture has been drawn
  #times: number[] = [];
  #level = LEVELS.length > 1 && LEVELS[0].ratio > 2 ? 1 : 0;
  #mayRise = this.#level > 0;
  #steady = false;
  #judgeFrom = performance.now() + 4000; // loading makes the first seconds slow on any device
  #slowFrom = { level: 0, typical: Infinity };
  #kick = 0;
  #ran = 0;
  #stood: Spot = { x: 0, z: 0 };
  #toRing = 0;
  #moods: [Mood, Mood] = ['rest', 'rest']; // by side
  #over = false;
  #close = 0; // how near the camera has come for the end of the match, 0 to 1
  #look = new THREE.Vector3();
  #beside = false;
  #fitting = false;
  #gags = new Gags();

  /** Resolves when the first picture can be drawn without a pause. */
  readonly ready: Promise<unknown>;

  constructor(canvas: HTMLCanvasElement) {
    this.#renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
    this.#renderer.debug.checkShaderErrors = import.meta.env.DEV; // checking makes players wait seconds at the start
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.#renderer.toneMappingExposure = 1.05;
    this.#world = buildWorld(this.#scene, this.#renderer);

    // Solid rubber, slightly out of round, creased like the old balls in museums.
    const hide = new THREE.TextureLoader().load('/ball.jpg');
    hide.colorSpace = THREE.SRGBColorSpace;
    hide.wrapS = hide.wrapT = THREE.MirroredRepeatWrapping;
    hide.repeat.set(4, 2);
    const round = new THREE.SphereGeometry(RADIUS, 40, 28);
    const p = round.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(1 + 0.016 * Math.sin(v.x * 21 + 1) * Math.cos(v.y * 25) + 0.012 * Math.sin(v.z * 33 + v.y * 14));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    round.computeVertexNormals();
    this.#rubber = new THREE.Mesh(round, new THREE.MeshStandardMaterial({ map: hide, bumpMap: hide, bumpScale: 5, roughness: 0.42, emissive: '#d9a27a', emissiveIntensity: 0 }));
    this.#rubber.castShadow = true;
    this.#ball.add(this.#rubber);
    this.#scene.add(this.#ball, this.#me.group, this.#them.group, this.#gags.group);
    this.#spot = new THREE.Mesh(new THREE.RingGeometry(CLOSE - 0.09, CLOSE, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }));
    this.#spot.position.y = 0.03;
    const cueMaterial = () => new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
    this.#cueRing = new THREE.Mesh(new THREE.RingGeometry(0.27, 0.31, 48), cueMaterial());
    this.#cueGoal = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.33, 48), cueMaterial());
    this.#cueGoal.material.opacity = 0.45;
    this.#cue.add(this.#cueGoal, this.#cueRing);
    this.#cue.renderOrder = 5;
    this.#mark = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3fe0ac', transparent: true, opacity: 0.8, depthWrite: false }));
    this.#mark.visible = false;
    this.#scene.add(this.#spot, this.#cue, this.#mark);

    this.#composer = new EffectComposer(this.#renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.#bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 1);
    this.#composer.addPass(new RenderPass(this.#scene, this.#camera));
    this.#composer.addPass(this.#bloom);
    this.#composer.addPass(new OutputPass());
    // Phones take the graphics away when memory runs short. It mostly comes back by itself; then ask for less.
    let gone = 0;
    canvas.addEventListener('webglcontextlost', () => { gone = window.setInterval(() => { if (!document.hidden) location.reload(); }, 3000); }); // the page rejoins a match by itself
    canvas.addEventListener('webglcontextrestored', () => {
      clearInterval(gone);
      this.#level = Math.min(LEVELS.length - 1, this.#level + 1);
      this.#mayRise = false;
      this.#resize();
    });
    // Fires after the canvas really has its new size; on iPhones the window's own resize event comes too soon.
    new ResizeObserver(() => {
      // Going in or out of full screen is slow for a moment on any device, and says nothing about its speed.
      this.#times = [];
      this.#judgeFrom = Math.max(this.#judgeFrom, performance.now() + 1500);
      this.#resize();
    }).observe(canvas);
    this.#resize();
    // Prepare every material side by side in the background, for the target they will be drawn to, so the menu answers at once.
    this.#renderer.setRenderTarget(this.#composer.readBuffer);
    this.ready = this.#renderer.compileAsync(this.#scene, this.#camera).catch(() => {}).then(() => { this.#judgeFrom = performance.now() + 4000; });
    this.#renderer.setRenderTarget(null);
  }

  #resize() {
    const { clientWidth: w, clientHeight: h } = this.#renderer.domElement;
    if (!w || !h) return;
    const { ratio, grass, glow } = LEVELS[this.#level];
    const pixelRatio = Math.min(ratio, devicePixelRatio);
    this.#bloom.enabled = glow > 0;
    const blades = this.#scene.getObjectByName('blades') as THREE.InstancedMesh;
    blades.count = Math.round(blades.instanceMatrix.count * grass);
    // Slower devices refresh shadows every second picture; nobody sees the difference.
    this.#renderer.shadowMap.autoUpdate = this.#level < 2;
    this.#camera.aspect = w / h;
    // Tall windows need a wider lens to keep both side walls in view.
    this.#camera.fov = this.#camera.aspect < 1 ? 62 : 43;
    // While choosing clothes the menu is on the left, so the player moves right.
    if (this.#fitting && this.#camera.aspect > 1) this.#camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
    // Upright, the controls fill the bottom, so the court moves up above them.
    else if (!this.#beside && this.#camera.aspect < 1) this.#camera.setViewOffset(w, h, 0, Math.max(0, 250 - h * 0.16), w, h);
    else this.#camera.clearViewOffset();
    this.#camera.updateProjectionMatrix();
    this.#renderer.setPixelRatio(pixelRatio);
    this.#renderer.setSize(w, h, false);
    this.#composer.setPixelRatio(pixelRatio);
    this.#composer.setSize(w, h);
    if (glow) this.#bloom.setSize(w * pixelRatio * glow, h * pixelRatio * glow); // soft anyway, so half the size looks the same
    // A new size wipes the canvas. Draw again at once, or the empty picture shows as a flicker.
    if (this.#started) this.#composer.render();
  }

  /** Turns court coordinates into this player's view, where they are always at +z. */
  #toView([x, y, z]: [number, number, number]) {
    return this.#you === 0 ? new THREE.Vector3(x, y, z) : new THREE.Vector3(-x, y, -z);
  }

  /** Puts the right people on court: `you` is the local player's seat, with one look for each seat. */
  /** Makes the partner and second rival and draws them once out of sight, so that a 2v2 starts without a pause. Call the result when a few pictures have been drawn. */
  warm() {
    this.#addPair().forEach((a) => a.group.position.setX(60));
    return () => this.#more!.forEach((a) => { a.group.visible = this.#cast.length === 4; });
  }

  #addPair() {
    if (!this.#more) {
      this.#more = [new Athlete(BASE_Z, 3), new Athlete(-BASE_Z, 5)];
      this.#scene.add(...this.#more.map((a) => a.group));
    }
    return this.#more;
  }

  dress(you: Seat, looks: Look[]) {
    this.#you = sideOf(you);
    this.#seat = you;
    const four = looks.length === 4;
    if (four) this.#addPair();
    const mates = [this.#me, this.#more?.[0]], rivals = [this.#them, this.#more?.[1]];
    this.#cast = looks.map((_, seat) => (seat === you ? mates : sideOf(seat) === this.#you ? mates.slice(1) : rivals.slice(seat >> 1))[0]!);
    this.#more?.forEach((a) => { a.group.visible = four; });
    looks.forEach((look, seat) => this.#cast[seat].dress(look));
  }

  /** Close-up of the player while choosing clothes. */
  fitting(on: boolean) {
    if (on !== this.#fitting) {
      this.#fitting = on;
      this.#resize();
    }
    this.#me.pose(on);
  }

  /** With the menu open there are no controls to keep clear of. */
  besideMenu(on: boolean) {
    if (on === this.#beside) return;
    this.#beside = on;
    this.#resize();
  }

  setTime(time: Time, instantly = false) { this.#world.setTime(time, instantly); }
  /** Changes the place around the court. Prepared in the background first, so nothing stops while it loads. */
  setPlace(place: Place) {
    return this.#world.setPlace(place, async (o) => {
      this.#renderer.setRenderTarget(this.#composer.readBuffer);
      const done = this.#renderer.compileAsync(o, this.#camera, this.#scene);
      this.#renderer.setRenderTarget(null);
      await done.catch(() => {});
    });
  }
  get quality() {
    const { width, height } = this.#renderer.domElement;
    return `${width}x${height}, step ${this.#level + 1} of ${LEVELS.length}`;
  }

  /** Which way the stick points: x to the right, z towards the rival, together at most 1. */
  steer(stick: Spot) { this.#stick = Number.isFinite(stick.x + stick.z) ? stick : { x: 0, z: 0 }; }

  /** Where the local player stands, in court terms. */
  get spot(): Spot {
    const { x, z } = this.#me.group.position;
    return { x: this.#you === 0 ? x : -x, z };
  }

  /** How far the arriving ball will be from the local player. */
  get far() { return this.#flight ? apart(this.spot, landing(this.#flight)) : 0; }

  /** The way from the local player to where the ball lands, for the guide's picture of a thumb. */
  get way(): Spot {
    const at = this.spot, to = this.#flight ? landing(this.#flight) : at, far = this.far || 1;
    return { x: (to.x - at.x) / far, z: (at.z - to.z) / far };
  }

  /** Where someone's spot on court is in this view. */
  #stand(seat: Seat, { x, z }: Spot): [x: number, z: number] { return [this.#you === 0 ? x : -x, sideOf(seat) === this.#you ? z : -z]; }

  /** Plays a funny scene; `side` lost the point. */
  gag(name: Gag, side: Player) {
    const victim = this.#side(side)[0];
    this.#gags.play(name, { camera: this.#camera, victim: () => victim.top, daze: () => victim.daze(), calm: matchMedia('(prefers-reduced-motion: reduce)').matches });
  }
  stopGag() { this.#gags.stop(); }

  otherAt(seat: Seat, at: Spot) { if (seat !== this.#seat) this.#cast[seat]?.moveTo(...this.#stand(seat, at)); }

  /** Puts everyone in their place at once. Call after dress(). */
  place(spots: Spot[]) { spots.forEach((at, seat) => this.#cast[seat].place(...this.#stand(seat, at))); }

  /** Partners do not walk through each other. Everyone else gives way to the local player, who decides where they are. */
  #apart() {
    this.#cast.forEach((a, i) => this.#cast.slice(i + 1).forEach((b) => {
      const p = a.group.position, q = b.group.position, x = q.x - p.x, z = q.z - p.z, far = Math.hypot(x, z) || 0.01, push = 0.7 - far;
      if (!(push > 0)) return;
      const mine = a === this.#me ? 0 : b === this.#me ? 1 : 0.5;
      p.x -= (x / far) * push * mine; p.z -= (z / far) * push * mine;
      q.x += (x / far) * push * (1 - mine); q.z += (z / far) * push * (1 - mine);
    }));
  }

  /** The stick moves the player. Nothing else does, except the step into a ball they pressed to hit. */
  #control(serverNow: number) {
    const f = this.#flight, me = this.#me, { x, z } = this.#stick;
    me.drive = null;
    if (f && this.#serve?.by === me) { // stands still to serve, with the ball coming down at the hip
      const x0 = this.#toView([f.x0, 0, 0]).x;
      return me.moveTo(x0 + HIP_X, f.z0);
    }
    if (f && receiver(f) === this.#you && f.shot !== 'ring' && !this.#loose && this.far < REACH && this.#tapped) { // the lunge into a ball they chose to hit
      const to = hipSpot(this.#you, f);
      return me.moveTo(this.#you === 0 ? to.x : -to.x, to.z);
    }
    me.drive = { x, z: -z };
  }

  apply(state: State) {
    const you = this.#you;
    const f = state.flight;
    if (f && f.start !== this.#flight?.start) {
      const hitter = this.#cast[f.by];
      this.#blendFrom.copy(this.#ball.position);
      this.#blendAt = performance.now();
      this.#loose = null;
      this.#tapped = this.#missed = false;
      this.#clanged = false;
      clearTimeout(this.#strike);
      if (state.event.type === 'serve') this.#serve ??= this.#send(hitter, 0, Math.max(300, f.start - this.#clock - GRAB_MS));
      else {
        this.#serve = null;
        if (receiver(f) !== f.from) this.#side(receiver(f)).forEach((a) => a.hop());
        const shot = f.shot === 'clang' ? 'ring' : f.shot;
        if (hitter === this.#swinging) hitter.strikeAs(shot);
        else if (f.by !== this.#seat) hitter.swing(shot, this.#toView(ballAt(f, 0)));
        if (f.by === this.#seat && state.event.grade === 'perfect') this.#kick = 1;
        hitSound(state.event.grade === 'perfect' ? 1 : state.event.grade === 'good' ? 0.6 : 0.3);
        gruntSound(f.by, sideOf(f.by) === you, shot === 'safe' ? 0.7 : 1);
        crowdSound(f.shot, state.rally);
      }
    }
    if (!f && this.#flight && !this.#loose) {
      const fault = state.event.type === 'fault';
      this.#loose = fault ? new THREE.Vector3(Math.random() < 0.5 ? -1.9 : 1.9, 3.4, state.event.by === you ? -2.6 : 2.6) : this.#exitSpeed(this.#flight);
    }
    if (f?.start !== this.#flight?.start) this.#guess = this.#swinging = null;
    this.#flight = f;
    this.#rally = state.rally;
    const { event, phase } = state;
    if (phase === 'point') this.#serve ??= this.#send(this.#cast[state.server], event.type === 'start' ? 0 : 700, 2300);
    else if (phase !== 'rally') this.#serve = null;
    const lost = event.type === 'miss' || event.type === 'fault';
    const mood = (p: Player): Mood => (phase === 'over' ? (state.winner === p ? 'win' : 'lose')
      : phase === 'waiting' ? 'rest' : phase === 'point' && lost ? (event.by === p ? 'down' : 'up') : 'play');
    this.#moods = [mood(0), mood(1)];
    this.#over = phase === 'over';
  }

  #side(side: Player) { return this.#cast.filter((_, seat) => sideOf(seat) === side); }

  #send(by: Athlete, wait: number, dur: number) { return { by, from: null, at: performance.now() + wait, dur, tossed: null, struck: false }; }

  /** The ball rolls to the server, who picks it up, tosses it and strikes it with the hip. Returns false when the ball is not being served. */
  #serveBall(now: number, serverNow: number): boolean {
    const s = this.#serve, f = this.#flight, ball = this.#ball.position;
    if (!s || now < s.at) return false;
    const left = f ? f.start - serverNow : Infinity;
    s.by.serve = f ? left : null;
    if (left < SWING_MS && !s.struck) {
      s.struck = true;
      s.by.swing('safe', this.#toView(ballAt(f!, 0)));
    }
    if (left <= 0) {
      this.#serve = null;
      this.#blendAt = -1e9; // the toss ends exactly where the flight begins
      hitSound(0.6);
      gruntSound(f!.by, sideOf(f!.by) === this.#you, 0.7);
      this.#side(receiver(f!)).forEach((a) => a.hop());
      return false;
    }
    this.#loose = null;
    s.from ??= ball.clone();
    if (left < TOSS_MS) {
      s.tossed ??= ball.clone();
      const T = TOSS_MS / 1000, t = T - left / 1000, to = this.#toView(ballAt(f!, 0)), up = (to.y - s.tossed.y) / T + 4.9 * T;
      ball.lerpVectors(s.tossed, to, t / T).setY(s.tossed.y + up * t - 4.9 * t * t);
      return true;
    }
    const run = Math.min(1, (now - s.at) / s.dur), far = 1 - (1 - run) ** 1.3, { x, z } = s.by.group.position;
    const feet = new THREE.Vector3(x, RADIUS, z - Math.sign(z) * 0.42);
    // Thrown back in by the people behind the court: three bounces, each lower, then it rolls.
    const arc = [0, 0.4, 0.66, 0.84].findLast((from) => run >= from)!, size = [0.4, 0.26, 0.18, 0][[0, 0.4, 0.66, 0.84].indexOf(arc)], k = size ? (run - arc) / size : 0;
    ball.lerpVectors(s.from, feet, far).setY(RADIUS + (arc ? 0 : (s.from.y - RADIUS) * (1 - k)) + 4.9 * (size * s.dur / 1000) ** 2 * k * (1 - k));
    if (left < GRAB_MS) ball.lerp(s.by.hands, Math.min(1, (GRAB_MS - left) / 160));
    return true;
  }

  /** Commits to the ball at once; the hip goes through it when it arrives. */
  swing(shot: Shot, err: number) {
    const f = this.#flight!, ball = this.#ball.position;
    this.#tapped = Math.abs(err) <= OK_MS;
    if (!this.#tapped) return;
    if (this.#loose) { // a late hit catches the ball where it has got to
      this.#loose = null;
      this.#blendFrom.copy(ball);
      this.#blendAt = performance.now();
    }
    const at = err > 0 ? ball.clone() : this.#toView(ballAt(f, 1)), out = resolveSwing(shot, err, this.#rally, this.far);
    if (out.type === 'return' || out.type === 'ring') {
      this.#guess = { from: this.#you, by: this.#seat, to: f.by, shot: out.type === 'ring' ? 'ring' : out.shot, x0: f.x1, z0: f.z1, x1: 0, z1: BASE_Z, side: f.x1 >= 0 ? 1 : -1, start: f.start + f.dur + Math.max(0, err), dur: out.dur };
    }
    clearTimeout(this.#strike);
    this.#strike = window.setTimeout(() => this.#me.swing(shot, at), Math.max(0, -err - SWING_MS));
  }

  #exitSpeed(f: Flight) {
    const v = this.#toView(ballAt(f, 1)).sub(this.#toView(ballAt(f, 0.97)));
    return v.divideScalar((0.03 * f.dur) / 1000).clampLength(0, 14);
  }

  #moveBall(now: number, serverNow: number, dt: number) {
    const ball = this.#ball.position;
    if (this.#serveBall(now, serverNow)) return;
    const f = this.#flight;
    if (f && !this.#loose) {
      const u = Math.max(0, (serverNow - f.start) / f.dur);
      const mine = receiver(f) === this.#you;
      if (f.shot === 'clang' && !this.#clanged && u >= CLANG_AT) {
        this.#clanged = true;
        stoneSound();
      }
      const late = serverNow - f.start - f.dur;
      // Someone who will not get there stretches just before the ball lands; someone who forgot to hit reacts just after.
      if (f.shot !== 'ring' && !this.#missed && !(mine && this.#tapped)) {
        const who = this.#cast[f.to], spot = this.#toView(ballAt(f, 1)), { x, z } = who.group.position;
        if (late > (Math.hypot(spot.x - x, spot.z - z) > REACH ? -150 : 130)) {
          this.#missed = true;
          who.miss(spot);
          gruntSound(f.to, mine, 0.8);
        }
      }
      // The others start their strike before the ball arrives, as people do, and may still miss it.
      if (f.shot !== 'ring' && f.to !== this.#seat && !this.#tapped && !this.#swinging && late > -SWING_MS) {
        const who = this.#cast[f.to], spot = this.#toView(ballAt(f, 1)), { x, z } = who.group.position;
        if (Math.hypot(spot.x - x, spot.z - z) <= REACH) (this.#swinging = who).swing('safe', spot);
      }
      // A rival's hit takes a moment to reach this phone, so their ball waits that little bit.
      if (u > 1.001 && (f.shot === 'ring' || (mine ? !this.#tapped : late > 90))) this.#loose = this.#exitSpeed(f);
      else {
        // Past the end, the server has yet to say what happened: a hit of our own is already on its way, a rival's still rests on the hip.
        const g = this.#guess, target = this.#toView(g && serverNow > g.start ? ballAt(g, Math.min(1, (serverNow - g.start) / g.dur)) : ballAt(f, Math.min(u, 1)));
        const blend = Math.min(1, (now - this.#blendAt) / 160);
        ball.lerpVectors(this.#blendFrom, target, blend);
      }
    }
    if (this.#loose) {
      this.#loose.y -= 9.8 * dt;
      ball.addScaledVector(this.#loose, dt);
      if (ball.y < RADIUS && this.#loose.y < 0) {
        ball.y = RADIUS;
        if (this.#loose.y > -0.7) this.#loose.multiplyScalar(Math.exp(-dt * 0.7)).setY(0); // too slow to bounce: it rolls
        else this.#loose.multiplyScalar(0.8).setY(this.#loose.y * -0.9);
      }
      if (Math.abs(ball.z) > 17 && ball.z * this.#loose.z > 0) this.#loose.z *= -0.3;
      if (Math.abs(ball.x) > 3.5 && ball.x * this.#loose.x > 0) this.#loose.x *= -0.5;
    }
  }

  /** The ball never goes into a body: it slides around it, and a ball nobody hit bounces off. */
  #offBodies() {
    const ball = this.#ball.position;
    if (ball.y > 1.75) return;
    for (const a of this.#cast) {
      if (this.#serve?.by === a) continue; // in the hands
      const { x, z } = a.middle, dx = ball.x - x, dz = ball.z - z, far = Math.hypot(dx, dz) || 0.01, deep = BODY + RADIUS - far;
      if (deep <= 0) continue;
      const nx = dx / far, nz = dz / far, into = this.#loose ? this.#loose.x * nx + this.#loose.z * nz : 0;
      ball.x += nx * deep;
      ball.z += nz * deep;
      if (into < 0) { this.#loose!.x -= nx * into * 1.4; this.#loose!.z -= nz * into * 1.4; }
    }
  }

  /** Solid rubber: heavy, pressed flat for a moment where it lands, and turned by the ground it touches. */
  #turnBall(dt: number) {
    const ball = this.#ball.position, v = ball.clone().sub(this.#wasAt).divideScalar(Math.max(dt, 0.001)), landed = this.#fall > 0.8 && v.y >= -0.1 && ball.y < 0.6;
    if (landed) {
      hitSound(Math.min(0.2, this.#fall / 40));
      this.#squash = Math.min(0.2, this.#fall * 0.025);
    }
    if (this.#serve?.by.serve != null && this.#serve.by.serve < GRAB_MS) this.#spin.multiplyScalar(Math.exp(-dt * 12)); // held
    else if (landed || ball.y < RADIUS + 0.01) this.#spin.set(v.z, 0, -v.x).divideScalar(RADIUS).clampLength(0, 40);
    this.#fall = Math.max(0, -v.y);
    this.#wasAt.copy(ball);
    const turn = this.#spin.length();
    if (turn > 0.01) this.#rubber.rotateOnWorldAxis(this.#spin.clone().divideScalar(turn), turn * dt);
    this.#squash *= Math.exp(-dt * 22);
    this.#ball.scale.set(1 + this.#squash / 2, 1 - this.#squash, 1 + this.#squash / 2);
  }

  #drawCue(serverNow: number) {
    const f = this.#flight;
    const incoming = !!f && receiver(f) === this.#you && serverNow >= seenAt(f) && !this.#tapped && !this.#loose;
    this.#spot.visible = incoming;
    this.#cue.visible = incoming && (f.to === this.#seat || this.far <= REACH); // a ball for the partner only shows where it lands
    if (!incoming) return;
    this.#spot.material.opacity = this.#cue.visible ? 0.85 : 0.35;
    this.#cue.position.set(this.#you === 0 ? f.x1 : -f.x1, HIP_Y, f.z1);
    this.#spot.position.set(this.#cue.position.x, 0.03, f.z1);
    this.#spot.material.color.set(this.far < REACH ? '#ffd23d' : '#ffffff');
    this.#cue.quaternion.copy(this.#camera.quaternion);
    const left = f.start + f.dur - serverNow;
    this.#cueRing.scale.setScalar(1 + Math.max(0, left / CUE_MS) * 3.2);
    this.#cueRing.material.opacity = THREE.MathUtils.clamp(1.3 - left / CUE_MS, 0, 1);
    const colour = Math.abs(left) <= PERFECT_MS ? '#ffd34d' : '#ffffff';
    this.#cueRing.material.color.set(colour);
    this.#cueGoal.material.color.set(colour);
  }

  /** Feet in the grass, one sound for each step the local player runs. */
  #steps() {
    const { x, z } = this.#me.group.position;
    this.#ran += Math.min(0.5, Math.hypot(x - this.#stood.x, z - this.#stood.z)); // a jump to another place is not a run
    this.#stood = { x, z };
    if (this.#ran < 0.8) return;
    this.#ran = 0;
    stepSound();
  }

  /** `serverNow` is the server's clock as this phone estimates it. */
  render(serverNow: number) {
    const now = performance.now();
    const elapsed = now - this.#last;
    this.#last = now;
    const dt = Math.min(elapsed / 1000, 0.05);
    const t = now / 1000;

    this.#clock = serverNow;
    for (const player of this.#cast) player.serve = null;
    this.#moveBall(now, serverNow, dt);
    this.#control(serverNow);
    this.#steps();
    this.#drawCue(serverNow);
    const ball = this.#ball.position;
    const f = this.#flight;
    // The server winds up for the toss just as for any other ball.
    const taker = f && f.shot !== 'ring' ? (this.#tapped ? this.#seat : f.to) : -1;
    this.#cast.forEach((player, seat) => { player.due = player.serve ?? (seat === taker ? f!.start + f!.dur - serverNow : null); });
    // Nobody celebrates before the ball is through the ring.
    const flying = this.#over && f && serverNow < f.start + f.dur, ended = this.#over && !flying;
    this.#cast.forEach((player, seat) => { player.mood = flying ? 'play' : this.#moods[sideOf(seat)]; });
    const team = this.#side(this.#you), beat = beatNow();
    for (const player of this.#cast) player.toCamera = ended && team.includes(player);
    // Partners come together for the end, side by side.
    if (ended && team.length > 1) {
      this.#me.drive = null;
      team.forEach((player, i) => player.moveTo(i ? 0.8 : -0.8, BASE_Z));
    }
    this.#close += (Number(ended) - this.#close) * (1 - Math.exp(-dt * 1.8));
    for (const player of this.#cast) {
      player.look.copy(ball);
      player.beat = beat;
      player.update(dt, t);
    }
    this.#apart();
    this.#offBodies();
    this.#turnBall(dt);
    this.#mark.visible = this.#cast.length === 4 && !ended;
    this.#mark.position.set(this.#me.group.position.x, 0.025, this.#me.group.position.z);
    // At the end the mascot dances with the winners, or it rains on the losers.
    const won = this.#moods[this.#you] === 'win', { x: endX, z: endZ } = this.#me.group.position;
    this.#gags.update(dt, beat, this.#beside ? (this.#camera.aspect > 1.8 ? 5 : 3.7) : null, ended && won ? new THREE.Vector3(team.length > 1 ? 0 : endX - 1.05, 0, endZ - 2.2) : null, ended && !won ? team.map((player) => player.top) : []);
    this.#renderer.toneMappingExposure = 1.05 + this.#gags.flash * 1.6;
    this.#world.update(t, Math.min(elapsed / 1000, 1));
    this.#bloom.strength = 0.22 + this.#world.night * 0.3;
    // Keeps a dark ball easy to follow in the dark.
    this.#rubber.material.emissiveIntensity = this.#world.night * 0.16;

    this.#aim(dt);
    this.#oddFrame = !this.#oddFrame;
    if (this.#oddFrame) this.#renderer.shadowMap.needsUpdate = true;
    this.#composer.render();
    this.#started = true;
    this.#keepSmooth(elapsed);
  }

  #aim(dt: number) {
    const tall = this.#camera.aspect < 1;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { x, z } = this.#me.group.position;
    // Turn towards the ring for a winning shot, and nudge forward on a perfect hit.
    const f = this.#flight;
    this.#toRing += (Number(!calm && !!f && (f.shot === 'ring' || this.#clock < seenAt(f))) - this.#toRing) * (1 - Math.exp(-dt * 2.5));
    this.#kick *= Math.exp(-dt * 7);
    this.#camera.position.set(x * 0.3, tall ? 4.6 : 3.1, (tall ? 16.6 : 16.2) + (z - BASE_Z) * 0.45 - (calm ? 0 : this.#kick * 0.45) - this.#toRing * 1.5);
    this.#look.set(x * 0.12, tall ? 2.2 : 2.4, -2);
    if (f) this.#look.lerp(this.#toView([f.side * RING_X, RING_Y, 0]), this.#toRing * 0.45);
    // Come close at the end, with the player on the right, beside the result.
    const duo = this.#cast.length === 4, beside = tall ? 0 : duo ? 2.3 : 1.95, at = duo ? 0 : x, away = duo ? (tall ? 6.8 : 5.2) : tall ? 4.4 : 3.5;
    this.#camera.position.lerp(new THREE.Vector3(at - 0.15, 1.5, z + away), this.#close);
    this.#look.lerp(new THREE.Vector3(at - beside, tall ? 0.5 : 1, z), this.#close);
    if (this.#fitting) {
      this.#camera.position.set(x + 0.4, 1.45, z + (tall ? 4.6 : 3.1));
      this.#look.set(x, tall ? 0.4 : 1.08, z);
    }
    this.#camera.lookAt(this.#look);
  }

  /** Finds the best picture this device can draw smoothly. */
  #keepSmooth(elapsed: number) {
    if (this.#steady || elapsed > 600 || this.#last < this.#judgeFrom) return; // over 600 ms means the tab was in the background
    if (this.#times.push(elapsed) < 90) return;
    // The middle value, so that one pause while something loads does not cost sharpness for the whole match.
    const typical = this.#times.sort((a, b) => a - b)[45];
    this.#times = [];
    if (typical > 21) {
      this.#mayRise = false;
      if (typical < this.#slowFrom.typical * 0.92) this.#slowFrom = { level: this.#level, typical };
      else if (this.#level >= this.#slowFrom.level + 2) {
        // Two steps down gained nothing: the device itself is capping frames, as iPhones do in Low Power Mode.
        this.#level = this.#slowFrom.level;
        this.#steady = true;
        return this.#resize();
      }
      if (this.#level < LEVELS.length - 1) {
        this.#level++;
        this.#resize();
      }
    } else if (this.#mayRise) {
      this.#mayRise = false;
      this.#level--;
      this.#resize();
    }
  }
}
