// The HUD: altitude gauge, island weight bar, sunstone tally, selected block hotbar, toast
// messages and the win / lose screen. It only writes DOM; it never touches the world or the
// renderer.

import { BLOCK_INFO, PICKABLE } from './blocks.js';

const DEFAULT_CEILING = 90; // blocks above the clouds that fill the gauge when no ceiling is given

function text(element, value) {
  if (element && element.textContent !== value) element.textContent = value;
}

function formatNumber(value) {
  return Math.round(value).toLocaleString('en-US');
}

export function formatTime(seconds) {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

const ENDINGS = {
  won: {
    kicker: 'Victory',
    title: 'SKYHOLD is lit',
    body: 'All twelve sunstones are out of the rock and the island is holding its place in the sky.',
  },
  lost: {
    kicker: 'Run lost',
    title: 'Swallowed by the clouds',
    body: 'The island sank below the cloud line. Mine blocks out to lift it — building weighs it down.',
  },
};

export class Hud {
  constructor() {
    this.hud = document.getElementById('hud');
    this.hint = document.getElementById('hint');
    this.toast = document.getElementById('toast');

    this.altitudeRoot = document.querySelector('.altitude');
    this.altitudeFill = document.querySelector('[data-altitude-fill]');
    this.altitudeValue = document.querySelector('[data-altitude-value]');
    this.weightFill = document.querySelector('[data-weight-fill]');
    this.weightValue = document.querySelector('[data-weight-value]');
    this.weightCap = document.querySelector('[data-weight-cap]');
    this.sunstoneValue = document.querySelector('[data-sunstones]');
    this.selectedLabel = document.querySelector('[data-selected]');
    this.slotsRoot = document.querySelector('[data-slots]');

    this.ending = document.getElementById('ending');
    this.endingCard = document.querySelector('[data-ending-card]');
    this.endingKicker = document.querySelector('[data-ending-kicker]');
    this.endingTitle = document.querySelector('[data-ending-title]');
    this.endingBody = document.querySelector('[data-ending-body]');
    this.endingSunstones = document.querySelector('[data-ending-sunstones]');
    this.endingTimeRow = document.querySelector('[data-ending-time-row]');
    this.endingTime = document.querySelector('[data-ending-time]');

    this.slots = new Map();
    for (let index = 0; index < PICKABLE.length; index += 1) {
      const type = PICKABLE[index];
      const info = BLOCK_INFO[type];

      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.dataset.kind = String(type);

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = info.swatch;

      const key = document.createElement('kbd');
      key.textContent = String(index + 1);

      const name = document.createElement('span');
      name.className = 'slot-name';
      name.textContent = info.name;

      slot.append(swatch, key, name);
      this.slotsRoot.append(slot);
      this.slots.set(type, slot);
    }

    this.toastTimer = 0;
    this.warning = false;
    this.last = {
      altitude: null,
      ceiling: null,
      weight: null,
      capacity: null,
      sunstones: null,
      total: null,
    };
  }

  setSelected(type) {
    for (const [slotType, slot] of this.slots) {
      slot.classList.toggle('is-selected', slotType === type);
    }
    text(this.selectedLabel, BLOCK_INFO[type]?.name ?? '—');
  }

  setLocked(locked) {
    this.hint?.classList.toggle('hidden', locked);
    this.hud?.classList.toggle('is-playing', locked);
  }

  // Flash the altitude meter once the island drifts close to the clouds.
  setWarning(active) {
    if (active === this.warning) return;
    this.warning = active;
    this.altitudeRoot?.classList.toggle('is-low', active);
  }

  update({ altitude, ceiling = DEFAULT_CEILING, weight, capacity, sunstones, sunstoneTotal }) {
    const last = this.last;

    if (altitude !== last.altitude || ceiling !== last.ceiling) {
      last.altitude = altitude;
      last.ceiling = ceiling;
      const rise = Math.max(0, Math.min(1, altitude / ceiling));
      if (this.altitudeFill) this.altitudeFill.style.height = `${(rise * 100).toFixed(1)}%`;
      text(this.altitudeValue, String(Math.max(0, Math.round(altitude))));
    }

    if (weight !== last.weight || capacity !== last.capacity) {
      last.weight = weight;
      last.capacity = capacity;
      const load = capacity > 0 ? Math.min(1, weight / capacity) : 1;
      if (this.weightFill) {
        this.weightFill.style.width = `${(load * 100).toFixed(1)}%`;
        this.weightFill.classList.toggle('is-heavy', load > 0.9);
      }
      text(this.weightValue, formatNumber(weight));
      text(this.weightCap, `/ ${formatNumber(capacity)}`);
    }

    if (sunstones !== last.sunstones || sunstoneTotal !== last.total) {
      last.sunstones = sunstones;
      last.total = sunstoneTotal;
      text(this.sunstoneValue, `${sunstones} / ${sunstoneTotal}`);
    }
  }

  flash(message, seconds = 2.2) {
    if (!this.toast) return;
    this.toast.textContent = message;
    this.toast.classList.add('is-visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.classList.remove('is-visible'), seconds * 1000);
  }

  // Win / lose screen. The time is only meaningful for a win, so the row is hidden on a loss.
  showEnd({ outcome, sunstones, sunstoneTotal, seconds }) {
    const ending = ENDINGS[outcome] ?? ENDINGS.lost;
    text(this.endingKicker, ending.kicker);
    text(this.endingTitle, ending.title);
    text(this.endingBody, ending.body);
    text(this.endingSunstones, `${sunstones} / ${sunstoneTotal}`);
    text(this.endingTime, formatTime(seconds));

    if (this.endingCard) {
      this.endingCard.dataset.outcome = outcome;
    }
    if (this.endingTimeRow) this.endingTimeRow.hidden = outcome !== 'won';
    if (this.ending) this.ending.hidden = false;

    // Drop the in-game chrome (hint, toast, crosshair) so the screen reads as finished.
    this.hud?.classList.add('is-ended');
    this.setWarning(false);
  }

  hideEnd() {
    if (this.ending) this.ending.hidden = true;
    this.hud?.classList.remove('is-ended');
  }
}
