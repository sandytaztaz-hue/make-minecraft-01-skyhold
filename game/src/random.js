// Seeded randomness for world generation: a tiny integer PRNG plus smooth 2D value noise. Every
// number here is derived from the seed, so the same seed always rebuilds the same island.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash a lattice point to a repeatable 0..1 value.
function lattice(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Value noise: hash the four corners around (x, z) and smooth-step between them.
export function valueNoise2(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const blendX = fx * fx * (3 - 2 * fx);
  const blendZ = fz * fz * (3 - 2 * fz);

  const nearLeft = lattice(x0, z0, seed);
  const nearRight = lattice(x0 + 1, z0, seed);
  const farLeft = lattice(x0, z0 + 1, seed);
  const farRight = lattice(x0 + 1, z0 + 1, seed);

  const near = nearLeft + (nearRight - nearLeft) * blendX;
  const far = farLeft + (farRight - farLeft) * blendX;
  return near + (far - near) * blendZ;
}

// A few octaves of value noise added together: broad hills with finer bumps on top.
export function fbm2(x, z, seed, octaves = 3) {
  let sum = 0;
  let weight = 0;
  let amplitude = 1;
  let frequency = 1;

  for (let octave = 0; octave < octaves; octave += 1) {
    sum += valueNoise2(x * frequency, z * frequency, seed + octave * 1013) * amplitude;
    weight += amplitude;
    amplitude *= 0.5;
    frequency *= 2.1;
  }

  return sum / weight;
}
