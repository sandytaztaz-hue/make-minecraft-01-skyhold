// Sound cues synthesised with the WebAudio API, so the game ships no audio files and makes no
// network requests. Every tone and noise burst below is built from oscillators and a buffer of
// random samples at runtime. Browsers block audio until the user has interacted with the page, so
// the context is created on the first click and stays silently optional if it cannot be created.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
  }

  // Called from a click (a real user gesture) so the browser will let us start audio.
  unlock() {
    if (this.ctx) {
      this.ctx.resume?.()?.catch?.(() => {});
      return;
    }
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    try {
      this.ctx = new Context();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  // The live context, resumed if the browser paused it after a tab switch. Null when audio was
  // never unlocked or is unavailable, in which case every cue is a no-op.
  ready() {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return null;
    if (ctx.state === 'suspended') ctx.resume?.()?.catch?.(() => {});
    return ctx;
  }

  // One shaped tone: `from` slides to `to` over `length`, fading in fast and out smoothly.
  tone({ type = 'sine', from, to = from, length = 0.2, gain = 0.5, delay = 0, curve = 'exponential' }) {
    const ctx = this.ready();
    if (!ctx) return;

    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    if (to !== from) {
      if (curve === 'linear') oscillator.frequency.linearRampToValueAtTime(to, start + length);
      else oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    }

    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.02, length * 0.2));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);

    oscillator.connect(envelope).connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + length + 0.02);
  }

  // A short burst of filtered white noise — the gritty half of a pick hitting rock.
  crunch({ length = 0.14, gain = 0.3, cutoff = 1600, delay = 0 }) {
    const ctx = this.ready();
    if (!ctx) return;

    if (!this.noise) {
      const samples = Math.floor(ctx.sampleRate * 0.35);
      const buffer = ctx.createBuffer(1, samples, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < samples; i += 1) data[i] = Math.random() * 2 - 1;
      this.noise = buffer;
    }

    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.35), start + length);

    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);

    source.connect(filter).connect(envelope).connect(this.master);
    source.start(start);
    source.stop(start + length + 0.02);
  }

  // Pick into rock: a low wooden thump with a crunch on top.
  mine() {
    this.tone({ type: 'triangle', from: 168, to: 62, length: 0.2, gain: 0.6 });
    this.crunch({ length: 0.15, gain: 0.32, cutoff: 1900 });
  }

  // Setting a block down: a soft knock that lands a little higher than mining.
  place() {
    this.tone({ type: 'triangle', from: 330, to: 190, length: 0.14, gain: 0.5 });
    this.crunch({ length: 0.07, gain: 0.16, cutoff: 900 });
  }

  // Lifting a sunstone: a bright rising three-note chime.
  sunstone() {
    [0, 0.09, 0.18].forEach((delay, index) => {
      this.tone({
        type: 'sine',
        from: [784, 988, 1319][index],
        length: 0.42,
        gain: 0.4,
        delay,
      });
    });
  }

  // Two falling low tones: a quiet klaxon for "the clouds are close".
  warning() {
    this.tone({ from: 196, length: 0.24, gain: 0.9 });
    this.tone({ from: 147, length: 0.24, gain: 0.9, delay: 0.26 });
  }
}
