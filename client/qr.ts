// The smallest QR code writer that covers an invite link: version 4, low error correction, one mask.
// shortcut: links up to 78 bytes, use a bigger version if invite links grow longer.
const SIZE = 33, DATA = 80, CHECK = 20;

const EXP: number[] = [], LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x & 128 ? (x << 1) ^ 0x11d : x << 1; }
const times = (a: number, b: number) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function checkBytes(data: number[]) {
  let way = [1];
  for (let i = 0; i < CHECK; i++) way = [...way, 0].map((c, j) => c ^ times(way[j - 1] ?? 0, EXP[i]));
  const rest = [...data, ...Array<number>(CHECK).fill(0)];
  data.forEach((_, i) => { const lead = rest[i]; way.forEach((c, j) => { rest[i + j] ^= times(c, lead); }); });
  return rest.slice(DATA);
}

/** Rows of dark (true) and light squares, or null when the text is too long. */
export function qr(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  if (bytes.length > DATA - 2) return null;
  const message = [4, ...[bytes.length, ...bytes].flatMap((b) => [b >> 4, b & 15]), 0];
  const data = Array.from({ length: message.length / 2 }, (_, i) => message[i * 2] * 16 + message[i * 2 + 1]);
  for (let i = 0; data.length < DATA; i++) data.push(i % 2 ? 0x11 : 0xec);
  const bits = [...data, ...checkBytes(data)].flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1));

  const grid: (boolean | undefined)[][] = Array.from({ length: SIZE }, () => Array(SIZE).fill(undefined));
  const rings = (row: number, col: number, dark: number[]) => {
    const r = dark.length - 1;
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (grid[row + y] && col + x >= 0 && col + x < SIZE) grid[row + y][col + x] = !!dark[Math.max(Math.abs(x), Math.abs(y))];
  };
  for (const [row, col] of [[3, 3], [3, SIZE - 4], [SIZE - 4, 3]]) rings(row, col, [1, 1, 0, 1, 0]);
  rings(26, 26, [1, 0, 1]);
  for (let i = 8; i < SIZE - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0;
  grid[SIZE - 8][8] = true;
  [...'111011111000100'].forEach((bit, i) => { // says: low correction, first mask
    const on = bit === '1';
    if (i < 8) grid[8][i < 6 ? i : i + 1] = on; else grid[i === 8 ? 7 : 14 - i][8] = on;
    if (i < 7) grid[SIZE - 1 - i][8] = on; else grid[8][SIZE - 15 + i] = on;
  });
  // The message runs up and down in columns two wide, from the right, stepping over the timing line.
  let at = 0, up = true;
  for (let col = SIZE - 1; col > 0; col -= 2, up = !up) {
    if (col === 6) col--;
    for (let i = 0; i < SIZE; i++) for (const x of [col, col - 1]) {
      const row = up ? SIZE - 1 - i : i;
      if (grid[row][x] === undefined) grid[row][x] = !!(bits[at++] ?? 0) !== ((row + x) % 2 === 0);
    }
  }
  return grid as boolean[][];
}
