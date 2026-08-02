// audio.js — procedural Web Audio SFX + looping chiptune background music.
// All sound is synthesized at runtime; no external assets are fetched.
// Classic script; registers on the global `T` namespace (works on file:// and http).

(function () {
  'use strict';
  var T = (window.T = window.T || {});

T.AudioEngine = class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.soundOn = true;
    this.musicOn = true;
    this.musicTimer = null;
    this.nextNoteTime = 0;
    this.step = 0;
    this.tempo = 132; // BPM
  }

  ensure() {
    if (this.ctx) return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.22;
    this.musicGain.connect(this.master);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.55;
    this.sfxGain.connect(this.master);
  }

  resume() {
    this.ensure();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setSound(on) {
    this.soundOn = on;
    if (this.master) this.master.gain.value = on ? 0.6 : 0;
  }

  // --- low-level tone helper ---
  tone(freq, dur, { type = 'square', gain = 0.3, when = 0, glideTo = null } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur, gain = 0.2, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const buffer = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1200;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // --- SFX ---
  sfxMove() { this.tone(220, 0.035, { type: 'square', gain: 0.12 }); }
  sfxRotate() { this.tone(520, 0.05, { type: 'square', gain: 0.16 }); }
  sfxLock() { this.tone(180, 0.07, { type: 'triangle', gain: 0.2, glideTo: 90 }); }
  sfxHardDrop() { this.tone(140, 0.06, { type: 'square', gain: 0.22, glideTo: 70 }); this.noise(0.05, 0.15); }
  sfxHold() { this.tone(660, 0.06, { type: 'triangle', gain: 0.18 }); }
  sfxLine(n) {
    const base = 440 + n * 110;
    this.tone(base, 0.09, { type: 'square', gain: 0.22 });
    this.tone(base * 1.5, 0.09, { type: 'square', gain: 0.16, when: 0.04 });
    if (n >= 4) this.tone(base * 2, 0.14, { type: 'square', gain: 0.2, when: 0.08 });
  }
  sfxTSpin() {
    this.tone(660, 0.06, { type: 'square', gain: 0.2 });
    this.tone(990, 0.08, { type: 'square', gain: 0.2, when: 0.05 });
    this.tone(1320, 0.1, { type: 'square', gain: 0.2, when: 0.11 });
  }
  sfxLevelUp() {
    [523, 659, 784, 1047].forEach((f, i) =>
      this.tone(f, 0.1, { type: 'square', gain: 0.22, when: i * 0.06 })
    );
  }
  sfxGameOver() {
    [440, 392, 349, 262].forEach((f, i) =>
      this.tone(f, 0.18, { type: 'triangle', gain: 0.25, when: i * 0.12 })
    );
  }

  // --- Background chiptune music ---
  // A short, original looping motif (bass + arpeggio) in A minor.
  startMusic() {
    this.ensure();
    if (!this.musicOn || this.musicTimer) return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.step = 0;
    const scheduleAhead = 0.12; // seconds
    const lookahead = 25;       // ms
    this.musicTimer = setInterval(() => this._scheduler(scheduleAhead), lookahead);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  setMusic(on) {
    this.musicOn = on;
    if (!on) this.stopMusic();
    else if (this.soundOn) this.startMusic();
  }

  _scheduler(scheduleAhead) {
    if (!this.ctx) return;
    const secPerStep = 0.125; // 1/8 note at 120bpm feel; tempo adjusts density
    while (this.nextNoteTime < this.ctx.currentTime + scheduleAhead) {
      this._playStep(this.step, this.nextNoteTime);
      this.nextNoteTime += secPerStep;
      this.step = (this.step + 1) % 32;
    }
  }

  // 32-step pattern. Notes in Hz.
  _playStep(step, when) {
    if (!this.musicOn || !this.ctx) return;
    const A2 = 110, E2 = 82.41, G2 = 98, D2 = 73.42, F2 = 87.31, C2 = 65.41;
    const bass = [A2, A2, E2, A2, G2, G2, D2, G2, F2, F2, C2, F2, E2, E2, A2, E2];
    const bassStep = bass[Math.floor(step / 2) % bass.length];
    if (step % 2 === 0) this._musicTone(bassStep, 0.22, 'triangle', 0.5, when);

    // Arp over A minor: A C E (A C E G)
    const scale = [440, 523.25, 659.25, 880, 659.25, 523.25, 783.99, 659.25];
    const note = scale[step % scale.length];
    this._musicTone(note, 0.11, 'square', 0.22, when);

    // Hi-hat-ish noise on offbeats.
    if (step % 2 === 1) this._musicNoise(0.03, 0.06, when);
  }

  _musicTone(freq, dur, type, gain, when) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  _musicNoise(dur, gain, when) {
    const buffer = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6000;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    src.start(when);
    src.stop(when + dur + 0.02);
  }
};
})();
