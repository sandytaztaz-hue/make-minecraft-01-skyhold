// Node-side checks for the parts of SKYHOLD that need no WebGL: the generated WebAudio cues and
// the screenshot staging (which digs tunnels, lays planks, moves the cloud deck and poses the
// camera). Small stubs stand in for the browser globals, so no browser is launched.
//
//   node tools/selftest.mjs

import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

const checks = [];
function check(name, run) {
  run();
  checks.push(name);
}

// ---- fake WebAudio ----------------------------------------------------------------------------

function makeAudio() {
  const started = { oscillators: 0, noise: 0 };

  class Node {
    connect(target) {
      return target;
    }
    disconnect() {}
  }
  class Param {
    constructor(value = 0) {
      this.value = value;
      this.events = 0;
    }
    setValueAtTime(value) {
      this.value = value;
      this.events += 1;
    }
    exponentialRampToValueAtTime(value) {
      this.value = value;
      this.events += 1;
    }
    linearRampToValueAtTime(value) {
      this.value = value;
      this.events += 1;
    }
  }
  class Gain extends Node {
    constructor() {
      super();
      this.gain = new Param(1);
    }
  }
  class Oscillator extends Node {
    constructor() {
      super();
      this.type = 'sine';
      this.frequency = new Param(0);
    }
    start() {
      started.oscillators += 1;
    }
    stop() {}
  }
  class Filter extends Node {
    constructor() {
      super();
      this.type = 'lowpass';
      this.frequency = new Param(0);
    }
  }
  class Source extends Node {
    constructor() {
      super();
      this.buffer = null;
    }
    start() {
      started.noise += 1;
    }
    stop() {}
  }
  class AudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.destination = new Node();
    }
    createGain() {
      return new Gain();
    }
    createOscillator() {
      return new Oscillator();
    }
    createBiquadFilter() {
      return new Filter();
    }
    createBufferSource() {
      return new Source();
    }
    createBuffer(channels, length) {
      const data = new Float32Array(length);
      return { getChannelData: () => data, length };
    }
    resume() {
      return Promise.resolve();
    }
  }

  return { AudioContext, started };
}

const audio = makeAudio();
globalThis.window = { AudioContext: audio.AudioContext };

const { Sfx } = await import('../game/src/sfx.js');

check('sound cues are silent before unlock', () => {
  const sfx = new Sfx();
  sfx.mine();
  sfx.place();
  sfx.sunstone();
  sfx.warning();
  assert.equal(sfx.ctx, null);
  assert.equal(audio.started.oscillators, 0);
});

const sfx = new Sfx();
sfx.unlock();
assert.ok(sfx.ctx, 'unlock should create an AudioContext');

check('mining plays a thump plus a noise crunch', () => {
  const before = { ...audio.started };
  sfx.mine();
  assert.equal(audio.started.oscillators, before.oscillators + 1);
  assert.equal(audio.started.noise, before.noise + 1);
});

check('placing plays a knock', () => {
  const before = audio.started.oscillators;
  sfx.place();
  assert.equal(audio.started.oscillators, before + 1);
});

check('a picked-up sunstone plays a three-note chime', () => {
  const before = audio.started.oscillators;
  sfx.sunstone();
  assert.equal(audio.started.oscillators, before + 3);
});

check('the low warning plays two tones', () => {
  const before = audio.started.oscillators;
  sfx.warning();
  assert.equal(audio.started.oscillators, before + 2);
});

check('the generated noise buffer holds random samples', () => {
  const noise = sfx.noise;
  assert.ok(noise, 'a noise buffer should have been built');
  const data = noise.getChannelData(0);
  let nonZero = 0;
  for (const sample of data) if (sample !== 0) nonZero += 1;
  assert.ok(nonZero > data.length * 0.9, 'noise samples should be filled');
  assert.ok(
    Math.min(...data) < -0.5 && Math.max(...data) > 0.5,
    'noise should span the full range',
  );
});

// ---- screenshot staging -----------------------------------------------------------------------

const title = { hidden: true };
const ending = { hidden: false, hiddenSet: false, setAttribute() {} };
const styles = [];
const bodyClasses = new Set();

globalThis.document = {
  body: {
    classList: {
      toggle(name, on) {
        if (on) bodyClasses.add(name);
        else bodyClasses.delete(name);
      },
      remove(name) {
        bodyClasses.delete(name);
      },
      contains(name) {
        return bodyClasses.has(name);
      },
    },
  },
  getElementById(id) {
    if (id === 'title') return title;
    if (id === 'ending') return ending;
    if (id === 'shot-warning-style') return styles[0] ?? null;
    return null;
  },
  createElement(tag) {
    const element = { tagName: tag, style: {}, textContent: '', append() {} };
    styles.push(element);
    return element;
  },
  head: { append() {} },
};

const { BLOCK } = await import('../game/src/blocks.js');
const { generateIsland } = await import('../game/src/island.js');
const { arrangeShot } = await import('../game/src/shots.js');

function makeState() {
  const island = generateIsland(20261128);
  const blocks = new Map(island.lookup);
  const changed = { added: [], removed: [] };
  const hud = { updates: 0, warning: false, locked: false };

  const world = {
    blocks,
    weight: 8019.75,
    capacity: 10025,
    sunstoneTotal: 12,
    addBlock(x, y, z, type) {
      const key = `${x},${y},${z}`;
      if (blocks.has(key)) return false;
      blocks.set(key, { x, y, z, type, depth: 0 });
      changed.added.push({ x, y, z, type });
      return true;
    },
    removeBlock(x, y, z) {
      const key = `${x},${y},${z}`;
      const block = blocks.get(key);
      if (!block) return null;
      blocks.delete(key);
      changed.removed.push(block);
      return block;
    },
  };

  const camera = {
    position: { value: [0, 0, 0], set(x, y, z) { this.value = [x, y, z]; } },
    target: null,
    lookAt(x, y, z) {
      this.target = [x, y, z];
    },
  };

  const state = {
    island,
    world,
    camera,
    hud: {
      update() {
        hud.updates += 1;
      },
      setWarning(value) {
        hud.warning = value;
      },
      setLocked(value) {
        hud.locked = value;
      },
    },
    sky: { scene: { children: [], add(child) { this.children.push(child); } } },
    altitude: 36.05,
    gaugeCeiling: 54.07,
    dangerAltitude: 9.01,
    sunstonesFound: 0,
    setAltitude(value) {
      state.altitude = value;
      changed.altitude = value;
    },
  };

  return { state, changed, hud };
}

check('the title scene shows the title layer and a wide vista', () => {
  const { state } = makeState();
  bodyClasses.clear();
  title.hidden = true;
  const apply = arrangeShot('title', state);
  assert.ok(bodyClasses.has('is-title'));
  assert.equal(title.hidden, false);
  apply();
  assert.deepEqual(state.camera.position.value, [-30, 4, -34]);
  assert.deepEqual(state.camera.target, [0, 13, 0]);
});

check('the cave scene digs a pocket around a sunstone and lights it', () => {
  const { state, changed, hud } = makeState();
  const apply = arrangeShot('cave', state);
  assert.ok(changed.removed.length > 0, 'rock should be removed for the pocket');
  assert.ok(
    state.sky.scene.children.length > 0,
    'a warm point light should be added to the cave',
  );
  apply();
  assert.ok(changed.removed.length > 0);
  assert.ok(hud.locked, 'the control hint should be hidden for stills');
  assert.deepEqual(state.camera.position.value.length, 3);
});

check('the bridge scene lays a two-wide timber span off the rim', () => {
  const { state, changed } = makeState();
  arrangeShot('bridge', state);
  const planks = changed.added.filter((block) => block.type === BLOCK.WOOD);
  const lanterns = changed.added.filter((block) => block.type === BLOCK.LANTERN);
  assert.equal(planks.length, 16, 'eight steps of two planks each');
  assert.equal(lanterns.length, 1);
  const xs = new Set(planks.map((block) => block.x));
  assert.equal(xs.size, 8);
});

check('the warning scene drops the island into the cloud deck and flags the meter', () => {
  const { state, changed, hud } = makeState();
  const apply = arrangeShot('warning', state);
  assert.ok(changed.altitude > 0 && changed.altitude < state.dangerAltitude);
  apply();
  assert.ok(hud.warning, 'the altitude meter should be in its warning state');
  assert.ok(styles.length > 0, 'the pulse should be frozen for a readable still');
});

check('an unknown scene is a no-op', () => {
  const { state } = makeState();
  const apply = arrangeShot('nope', state);
  apply();
  assert.deepEqual(state.camera.position.value, [0, 0, 0]);
});

await sleep(10);
console.log(`${checks.length} checks passed`);
for (const name of checks) console.log(`  ok  ${name}`);
