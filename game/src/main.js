// Entry point: builds the sky, island, clouds, player and input, then runs the frame loop.
// Nothing here fetches anything: every file is served from this folder.

import { Clouds } from './clouds.js';
import { Input } from './input.js';
import { generateIsland } from './island.js';
import { Player } from './player.js';
import { Sky } from './sky.js';
import { World } from './world.js';

const canvas = document.getElementById('game');
const hint = document.getElementById('hint');

const requestedSeed = Number(new URLSearchParams(location.search).get('seed'));
const seed = Number.isFinite(requestedSeed) && requestedSeed > 0 ? requestedSeed : 20261128;

const sky = new Sky(canvas);
const island = generateIsland(seed);
const world = new World(island, sky.scene);
const clouds = new Clouds(sky.scene, world.bounds.min.y, seed);
const player = new Player(island.spawn);
const input = new Input(canvas);

input.onLockChange = (locked) => hint.classList.toggle('hidden', locked);
canvas.addEventListener('click', () => input.lock());

const state = {
  seed,
  island,
  world,
  clouds,
  player,
  input,
  camera: sky.camera,
  frames: 0,
  ready: false,
};
window.__skyhold = state;

// A player who walks off the rim falls into the sky; put them back on the island.
const VOID_Y = world.bounds.min.y - 40;

let previous = performance.now();
function frame(now) {
  const dt = Math.min((now - previous) / 1000, 0.05);
  previous = now;

  player.update(dt, input, world);
  if (player.position.y < VOID_Y) player.respawn();
  player.applyToCamera(sky.camera);
  clouds.update(dt);
  sky.render();

  state.frames += 1;
  if (!state.ready) {
    state.ready = true;
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
