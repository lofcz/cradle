// PCM helpers: s16 mono resampling (linear; speech-grade) and float conversions.
export function resample16(src: Int16Array, rate: number): Int16Array { return resample(src, rate, 16000); }
export function resample(src: Int16Array, from: number, to: number): Int16Array {
  if (from === to) return src;
  const n = Math.floor(src.length * to / from), out = new Int16Array(n), k = from / to;
  for (let i = 0; i < n; i++) { const x = i * k, j = Math.floor(x), f = x - j; out[i] = (src[j] ?? 0) * (1 - f) + (src[j + 1] ?? src[j] ?? 0) * f; }
  return out;
}
