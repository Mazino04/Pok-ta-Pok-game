// The sponsor around the court: boards behind the far end, banners on the walls and the logo painted on the ground.
// The logo is public/smart.svg, traced from the real one. Replace that file to change it everywhere.
import * as THREE from 'three';
import type { Place } from '../shared/rules.ts';

export const ORANGE = '#ff8500', BLUE = '#004d9d';
const logo = await new THREE.ImageLoader().loadAsync('/smart.svg');
const SHAPE = logo.width / logo.height;

/** Draws the logo `w` wide with its middle at x, y; in one colour when given. */
export function drawLogo(c: CanvasRenderingContext2D, x: number, y: number, w: number, colour?: string) {
  const h = w / SHAPE, own = document.createElement('canvas');
  own.width = Math.ceil(w);
  own.height = Math.ceil(h);
  const o = own.getContext('2d')!;
  o.drawImage(logo, 0, 0, w, h);
  if (colour) {
    o.globalCompositeOperation = 'source-in';
    o.fillStyle = colour;
    o.fillRect(0, 0, w, h);
  }
  c.drawImage(own, x - w / 2, y - h / 2);
}

export function picture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

export function shaded(c: CanvasRenderingContext2D, height: number, ...colours: string[]) {
  const g = c.createLinearGradient(0, 0, 0, height);
  colours.forEach((colour, i) => g.addColorStop(i / (colours.length - 1), colour));
  return g;
}

/** A row of Maya step frets, `s` high. */
function frets(c: CanvasRenderingContext2D, y: number, w: number, s: number) {
  const n = Math.round(w / (s * 1.5)), long = w / n, u = s / 4;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) c.fillRect(i * long + k * u * 0.75, y + s - (k + 1) * u, long - k * u * 1.5 - u, u + 0.6);
  }
}

const FONT = 'Myriad Pro, "Segoe UI", "Open Sans", Roboto, system-ui, sans-serif';
/** Printed boards and cloth, lit a little from within so that they can be read at night. */
const printed = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, color: '#b4b4b4', roughness: 0.9, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.1, side: THREE.DoubleSide });

function banner() {
  const group = new THREE.Group(), W = 768, H = 1536;
  const cloth = new THREE.PlaneGeometry(1.55, 3.1, 24, 24), p = cloth.attributes.position;
  // Hangs in soft folds that open towards the hem.
  for (let i = 0; i < p.count; i++) {
    const down = 0.5 - p.getY(i) / 3.1;
    p.setZ(i, (Math.sin(p.getX(i) * 9 + 0.6) * 0.035 + Math.sin(p.getX(i) * 4 - down * 3) * 0.03) * (0.25 + down));
  }
  cloth.computeVertexNormals();
  const face = new THREE.Mesh(cloth, bannerLook ??= printed(picture(W, H, (c) => {
    c.fillStyle = shaded(c, H, '#ff9414', ORANGE, '#ee7600');
    c.fillRect(0, 0, W, H);
    // The smile of the logo parts the two colours.
    c.fillStyle = '#fff';
    c.beginPath(); c.moveTo(0, 1010); c.quadraticCurveTo(W / 2, 1240, W, 1010); c.lineTo(W, 1055); c.quadraticCurveTo(W / 2, 1300, 0, 1055); c.fill();
    c.fillStyle = shaded(c, H, BLUE, BLUE, '#003a7a');
    c.beginPath(); c.moveTo(0, 1055); c.quadraticCurveTo(W / 2, 1300, W, 1055); c.lineTo(W, H); c.lineTo(0, H); c.fill();
    c.fillStyle = 'rgb(255 255 255 / .92)';
    frets(c, 52, W, 54);
    c.fillStyle = ORANGE;
    frets(c, H - 106, W, 54);
    drawLogo(c, W / 2, 370, 640, '#fff');
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.font = `italic 700 104px ${FONT}`;
    ['Bringing', 'People', 'Together'].forEach((word, i) => c.fillText(word, W / 2, 690 + i * 122));
    c.strokeStyle = 'rgb(0 0 0 / .16)';
    c.lineWidth = 12;
    c.strokeRect(6, 6, W - 12, H - 12); // the sewn edge
  })));
  face.castShadow = face.receiveShadow = true;
  const wood = new THREE.MeshStandardMaterial({ color: '#5a3d26', roughness: 0.8 }), rod = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 1.75, 6, 12).rotateZ(Math.PI / 2), wood);
  rod.position.y = 1.56;
  rod.castShadow = true;
  group.add(face, rod);
  return group;
}
let bannerLook: THREE.Material | undefined;

export function sponsor() {
  const group = new THREE.Group();
  const LONG = 3072, HIGH = 270;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 0.95), printed(picture(LONG, HIGH, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, LONG, HIGH);
    c.fillStyle = shaded(c, HIGH, '#0a5fb8', BLUE, '#003a7a');
    c.beginPath(); c.moveTo(790, 0); c.lineTo(LONG - 710, 0); c.lineTo(LONG - 790, HIGH); c.lineTo(710, HIGH); c.fill();
    c.fillStyle = ORANGE;
    for (const x of [700, LONG - 790]) { c.beginPath(); c.moveTo(x + 60, 0); c.lineTo(x + 90, 0); c.lineTo(x + 10, HIGH); c.lineTo(x - 20, HIGH); c.fill(); }
    for (const x of [360, LONG - 360]) drawLogo(c, x, HIGH / 2 + 2, 520);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `italic 700 128px ${FONT}`;
    c.fillText('Bringing People Together', LONG / 2, HIGH / 2 + 4, 1480);
  })));
  front.position.set(0, 0.52, -11.63);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(10.95, 1.08, 0.14), new THREE.MeshStandardMaterial({ color: '#16233a', roughness: 0.5 }));
  frame.position.set(0, 0.54, -11.71);
  frame.castShadow = true;

  // Hung on the ends of the walls that face the players.
  const hung = [-1, 1].map((side) => {
    const b = banner();
    b.position.x = side * 5.7;
    return b;
  });

  // Tall on the ground, so that it looks right from where the players see it. Grass and feet have worn little holes in the paint.
  const paint = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 6).rotateX(-Math.PI / 2).translate(0, 0.03, 0), new THREE.MeshStandardMaterial({
    map: picture(2048, 1024, (c) => {
      drawLogo(c, 1024, 512, 2000);
      c.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 9000; i++) {
        c.globalAlpha = Math.random() * 0.55;
        c.beginPath(); c.ellipse(Math.random() * 2048, Math.random() * 1024, 1 + Math.random() * 3, 1 + Math.random() * 2, Math.random() * 3, 0, 7); c.fill();
      }
    }), transparent: true, opacity: 0.85, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  paint.receiveShadow = true;
  group.add(front, frame, ...hung, paint);
  return {
    group,
    /** The walls of each place end somewhere else. */
    fit(place: Place) { for (const b of hung) b.position.set(b.position.x, place === 'caracol' ? 2.6 : 2.35, place === 'caracol' ? 1.32 : 4.66); },
  };
}
