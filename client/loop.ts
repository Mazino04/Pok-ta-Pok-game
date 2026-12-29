/** Makes sound repeat without a cut: what follows `end` melts into the start, so playing on from `start` after `end` sounds like one long piece. All in samples; `fade` samples after `end` must exist. */
export function meltLoop(data: Float32Array, start: number, end: number, fade: number) {
  for (let i = 0; i < fade; i++) {
    const turn = (i / fade) * (Math.PI / 2); // keeps the loudness level all the way through
    data[start + i] = data[start + i] * Math.sin(turn) + data[end + i] * Math.cos(turn);
  }
}
