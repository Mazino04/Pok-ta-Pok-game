// The sponsor around the court: boards behind the far end, banners on the walls and the logo painted on the ground.
// To use another drawing of the logo, replace public/smart.svg.
import * as THREE from 'three';
import type { Place } from '../shared/rules.ts';

export const ORANGE = '#f58a1f', BLUE = '#1f4f9e';
const logo = await new THREE.ImageLoader().loadAsync('/smart.svg');
const SHAPE = logo.width / logo.height;

/** Draws the logo `w` wide with its middle at x, y; in one colour when given. */
export function drawLogo(c: CanvasRenderingContext2D, x: number, y: number, w: number, colour?: string) {
  const h = w / SHAPE, own = new OffscreenCanvas(Math.ceil(w), Math.ceil(h)), o = own.getContext('2d')!;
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
  t.anisotropy = 8;
  return t;
}

const FONT = 'Montserrat, "Segoe UI", Roboto, system-ui, sans-serif';
/** Printed boards and cloth, lit a little from within so that they can be read at night. */
const printed = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, color: '#b4b4b4', roughness: 0.9, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.1, side: THREE.DoubleSide });

export function sponsor() {
  const group = new THREE.Group();
  const boards = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.95, 0.12), printed(picture(2048, 180, (c) => {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    [['#fff', ''], [BLUE, 'Bringing People Together'], ['#fff', '']].reduce((x, [back, text]) => {
      const w = text ? 1048 : 500;
      c.fillStyle = back;
      c.fillRect(x, 0, w, 180);
      if (text) {
        c.fillStyle = '#fff';
        c.font = `italic 700 78px ${FONT}`;
        c.fillText(text, x + w / 2, 94, w - 60);
      } else drawLogo(c, x + w / 2, 92, 350);
      return x + w;
    }, 0);
    c.fillStyle = ORANGE;
    c.fillRect(0, 0, 2048, 10);
  })));
  boards.position.set(0, 0.48, -11.7);
  boards.castShadow = true;

  // Hung on the ends of the walls that face the players.
  const cloth = printed(picture(384, 768, (c) => {
    c.fillStyle = ORANGE;
    c.fillRect(0, 0, 384, 768);
    c.fillStyle = BLUE;
    c.fillRect(0, 640, 384, 128);
    drawLogo(c, 192, 200, 330, '#fff');
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.font = `italic 700 54px ${FONT}`;
    ['Bringing', 'People', 'Together'].forEach((word, i) => c.fillText(word, 192, 400 + i * 74));
  }));
  const hung = [-1, 1].map((side) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3), cloth);
    m.position.x = side * 5.7;
    return m;
  });

  // Tall on the ground, so that it looks right from where the players see it.
  const paint = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.6).rotateX(-Math.PI / 2).translate(0, 0.03, 0), new THREE.MeshStandardMaterial({
    map: picture(1024, 512, (c) => drawLogo(c, 512, 256, 1000)), transparent: true, opacity: 0.8, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  paint.receiveShadow = true;
  group.add(boards, ...hung, paint);
  return {
    group,
    /** The walls of each place end somewhere else. */
    fit(place: Place) { for (const m of hung) m.position.set(m.position.x, place === 'caracol' ? 2.6 : 2.3, place === 'caracol' ? 1.3 : 4.62); },
  };
}
