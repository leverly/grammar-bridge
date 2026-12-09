const TAU = Math.PI * 2;

export const SOUND_NAMES = [
  'click',
  'hover',
  'blockDrop',
  'whoosh',
  'snap',
  'chime',
  'crack',
  'splash',
  'wrong',
  'coin',
  'step',
  'jump',
  'land',
  'levelComplete',
  'star',
  'whoop',
  'fanfare',
  'unlock',
];

export const SOUND_DURATIONS = {
  click: 0.12,
  hover: 0.12,
  blockDrop: 0.28,
  whoosh: 0.4,
  snap: 0.32,
  chime: 0.72,
  crack: 0.48,
  splash: 0.72,
  wrong: 0.62,
  coin: 0.6,
  step: 0.16,
  jump: 0.34,
  land: 0.24,
  levelComplete: 2.8,
  star: 1.4,
  whoop: 0.66,
  fanfare: 3.0,
  unlock: 1.5,
};

const THEMES = [
  {
    name: 'spring morning',
    bpm: 96,
    root: 60,
    chords: [[0, 4, 7], [5, 9, 12], [9, 12, 16], [7, 11, 14]],
    drums: true,
    bell: false,
    warmth: 1,
  },
  {
    name: 'seaside',
    bpm: 104,
    root: 65,
    chords: [[0, 4, 7], [5, 9, 12], [2, 5, 9], [7, 11, 14]],
    drums: true,
    bell: false,
    warmth: 0.95,
  },
  {
    name: 'autumn sunset',
    bpm: 88,
    root: 67,
    chords: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]],
    drums: true,
    bell: false,
    warmth: 0.82,
  },
  {
    name: 'starry night',
    bpm: 80,
    root: 57,
    chords: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
    drums: false,
    bell: true,
    warmth: 0.9,
  },
  {
    name: 'cloud rainbow',
    bpm: 108,
    root: 62,
    chords: [[0, 4, 7], [7, 11, 14], [9, 13, 16], [2, 6, 9]],
    drums: true,
    bell: false,
    warmth: 1.08,
  },
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function setEnvelope(param, start, duration, peak, attack = 0.008, release = 0.08) {
  const end = start + duration;
  const attackEnd = Math.min(end, start + attack);
  const releaseStart = Math.max(attackEnd, end - release);
  param.setValueAtTime(0.0001, start);
  param.linearRampToValueAtTime(peak, attackEnd);
  param.setValueAtTime(peak, releaseStart);
  param.linearRampToValueAtTime(0.0001, end);
}

function tone(ctx, destination, frequency, start, duration, peak, options = {}) {
  const oscillator = ctx.createOscillator();
  const envelope = ctx.createGain();
  oscillator.type = options.type || 'sine';
  oscillator.frequency.setValueAtTime(frequency, start);
  if (options.endFrequency) {
    oscillator.frequency.linearRampToValueAtTime(options.endFrequency, start + duration);
  }
  if (options.detune) oscillator.detune.setValueAtTime(options.detune, start);
  setEnvelope(envelope.gain, start, duration, peak, options.attack, options.release);
  oscillator.connect(envelope);
  envelope.connect(destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.006);
  return oscillator;
}

const noiseBuffers = new WeakMap();

function getNoiseBuffer(ctx) {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    const length = Math.ceil(ctx.sampleRate * 2);
    buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
}

function noiseSweep(ctx, destination, start, duration, peak, options = {}) {
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const envelope = ctx.createGain();
  source.buffer = getNoiseBuffer(ctx);
  filter.type = options.filterType || 'bandpass';
  filter.Q.setValueAtTime(options.q || 0.8, start);
  filter.frequency.setValueAtTime(options.startFrequency || 700, start);
  filter.frequency.linearRampToValueAtTime(
    options.endFrequency || options.startFrequency || 700,
    start + duration,
  );
  setEnvelope(
    envelope.gain,
    start,
    duration,
    peak,
    options.attack === undefined ? 0.008 : options.attack,
    options.release === undefined ? 0.08 : options.release,
  );
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(destination);
  source.start(start);
  source.stop(start + duration + 0.006);
}

function playCoin(ctx, destination, start, opts, pitch) {
  const scale = [0, 2, 4, 7, 9, 12, 14];
  const index = Math.max(0, Math.floor(Number(opts.index) || 0));
  const semitones = scale[index % scale.length] + 12 * Math.floor(index / scale.length);
  const root = 76 + semitones;
  [0, 4, 7].forEach((step, i) => {
    const at = start + i * 0.115;
    const hz = midiToHz(root + step) * pitch;
    tone(ctx, destination, hz, at, 0.3 - i * 0.025, 0.072 - i * 0.009, {
      attack: 0.003,
      release: 0.23,
    });
    tone(ctx, destination, hz * 2.01, at, 0.18, 0.016, {
      attack: 0.002,
      release: 0.15,
    });
  });
}

export function renderSound(ctx, destination, name, opts = {}) {
  const start = opts.startTime === undefined ? ctx.currentTime : opts.startTime;
  const pitch = Number.isFinite(opts.pitchMultiplier) ? opts.pitchMultiplier : 1;
  const index = clamp(Math.floor(Number(opts.index) || 0), 0, 12);

  switch (name) {
    case 'click':
      tone(ctx, destination, 1120 * pitch, start, 0.09, 0.075, {
        endFrequency: 620 * pitch,
        attack: 0.002,
        release: 0.075,
      });
      break;
    case 'hover':
      tone(ctx, destination, 1450 * pitch, start, 0.085, 0.043, {
        endFrequency: 920 * pitch,
        attack: 0.002,
        release: 0.075,
      });
      break;
    case 'blockDrop': {
      const rowPitch = pitch * (1 + index * 0.018);
      noiseSweep(ctx, destination, start, 0.22, 0.105, {
        filterType: 'lowpass',
        startFrequency: 850,
        endFrequency: 230,
        q: 0.7,
        attack: 0.002,
        release: 0.17,
      });
      tone(ctx, destination, 155 * rowPitch, start, 0.2, 0.13, {
        endFrequency: 72 * rowPitch,
        attack: 0.002,
        release: 0.16,
      });
      tone(ctx, destination, 310 * rowPitch, start, 0.12, 0.038, {
        endFrequency: 165 * rowPitch,
        attack: 0.002,
        release: 0.1,
      });
      break;
    }
    case 'whoosh':
      noiseSweep(ctx, destination, start, 0.35, 0.12, {
        filterType: 'bandpass',
        startFrequency: 280,
        endFrequency: 1800,
        q: 0.65,
        attack: 0.045,
        release: 0.13,
      });
      break;
    case 'snap': {
      const combo = clamp(Math.floor(Number(opts.combo) || 1), 1, 6);
      const comboPitch = pitch * (1 + (combo - 1) * 0.055);
      tone(ctx, destination, 172 * comboPitch, start, 0.17, 0.12, {
        endFrequency: 82 * comboPitch,
        attack: 0.002,
        release: 0.14,
      });
      tone(ctx, destination, 980 * comboPitch, start, 0.075, 0.09, {
        endFrequency: 520 * comboPitch,
        attack: 0.001,
        release: 0.065,
      });
      noiseSweep(ctx, destination, start, 0.09, 0.065, {
        filterType: 'highpass',
        startFrequency: 1100,
        endFrequency: 600,
        q: 0.7,
        attack: 0.001,
        release: 0.075,
      });
      if (combo >= 3) {
        tone(ctx, destination, 1320 * comboPitch, start + 0.035, 0.2, 0.035, {
          endFrequency: 1760 * comboPitch,
          attack: 0.003,
          release: 0.17,
        });
      }
      break;
    }
    case 'chime': {
      const notes = [72, 76, 79, 84];
      notes.forEach((midi, i) => {
        const at = start + i * 0.12;
        const hz = midiToHz(midi) * pitch;
        tone(ctx, destination, hz, at, 0.36, 0.083, {
          attack: 0.003,
          release: 0.3,
        });
        tone(ctx, destination, hz * 2.005, at, 0.22, 0.018, {
          attack: 0.002,
          release: 0.2,
        });
      });
      break;
    }
    case 'crack':
      [0, 0.095, 0.2, 0.29].forEach((offset, i) => {
        noiseSweep(ctx, destination, start + offset, 0.085, 0.115 - i * 0.014, {
          filterType: 'bandpass',
          startFrequency: 1300 - i * 110,
          endFrequency: 420,
          q: 1.3,
          attack: 0.001,
          release: 0.055,
        });
      });
      tone(ctx, destination, 105 * pitch, start + 0.025, 0.27, 0.085, {
        endFrequency: 48 * pitch,
        attack: 0.003,
        release: 0.22,
      });
      break;
    case 'splash':
      noiseSweep(ctx, destination, start, 0.58, 0.14, {
        filterType: 'bandpass',
        startFrequency: 1450,
        endFrequency: 280,
        q: 1.05,
        attack: 0.008,
        release: 0.34,
      });
      tone(ctx, destination, 690 * pitch, start + 0.015, 0.42, 0.045, {
        endFrequency: 215 * pitch,
        attack: 0.006,
        release: 0.32,
      });
      break;
    case 'wrong':
      tone(ctx, destination, 445 * pitch, start, 0.28, 0.064, {
        endFrequency: 370 * pitch,
        type: 'triangle',
        attack: 0.012,
        release: 0.22,
      });
      tone(ctx, destination, 348 * pitch, start + 0.22, 0.3, 0.058, {
        endFrequency: 262 * pitch,
        type: 'triangle',
        attack: 0.012,
        release: 0.24,
      });
      break;
    case 'coin':
      playCoin(ctx, destination, start, opts, pitch);
      break;
    case 'step':
      noiseSweep(ctx, destination, start, 0.105, 0.055, {
        filterType: 'lowpass',
        startFrequency: 680,
        endFrequency: 220,
        q: 0.7,
        attack: 0.001,
        release: 0.085,
      });
      tone(ctx, destination, 128 * pitch, start, 0.105, 0.055, {
        endFrequency: 82 * pitch,
        attack: 0.001,
        release: 0.085,
      });
      break;
    case 'jump':
      tone(ctx, destination, 205 * pitch, start, 0.28, 0.09, {
        endFrequency: 760 * pitch,
        type: 'triangle',
        attack: 0.012,
        release: 0.16,
      });
      tone(ctx, destination, 310 * pitch, start, 0.22, 0.025, {
        endFrequency: 980 * pitch,
        attack: 0.018,
        release: 0.13,
      });
      break;
    case 'land':
      tone(ctx, destination, 145 * pitch, start, 0.18, 0.13, {
        endFrequency: 58 * pitch,
        attack: 0.002,
        release: 0.15,
      });
      noiseSweep(ctx, destination, start, 0.11, 0.055, {
        filterType: 'lowpass',
        startFrequency: 560,
        endFrequency: 180,
        q: 0.7,
        attack: 0.001,
        release: 0.085,
      });
      break;
    case 'levelComplete': {
      const melody = [67, 72, 76, 79, 84, 79, 84, 88];
      melody.forEach((midi, i) => {
        const at = start + i * 0.2;
        const hz = midiToHz(midi) * pitch;
        tone(ctx, destination, hz, at, 0.42, 0.075, {
          attack: 0.004,
          release: 0.36,
        });
        tone(ctx, destination, hz * 2, at, 0.25, 0.013, {
          attack: 0.003,
          release: 0.21,
        });
      });
      [60, 64, 67, 72].forEach((midi, i) => {
        tone(ctx, destination, midiToHz(midi) * pitch, start + 1.5, 1.1, 0.027, {
          attack: 0.09,
          release: 0.8,
        });
      });
      break;
    }
    case 'star': {
      const notes = [84, 88, 91, 96, 100, 96, 103];
      notes.forEach((midi, i) => {
        const at = start + i * 0.095;
        const hz = midiToHz(midi) * pitch;
        tone(ctx, destination, hz, at, 0.52, 0.078, {
          attack: 0.002,
          release: 0.46,
        });
        tone(ctx, destination, hz * 2.01, at, 0.32, 0.026, {
          attack: 0.002,
          release: 0.29,
        });
      });
      break;
    }
    case 'whoop':
      tone(ctx, destination, 430 * pitch, start, 0.52, 0.072, {
        endFrequency: 990 * pitch,
        type: 'sine',
        attack: 0.035,
        release: 0.25,
      });
      tone(ctx, destination, 645 * pitch, start, 0.46, 0.025, {
        endFrequency: 1480 * pitch,
        type: 'triangle',
        attack: 0.045,
        release: 0.23,
      });
      break;
    case 'fanfare': {
      // 两下鼓点、上行号角、收束和弦、尾部星铃
      [0, 0.16].forEach((at, i) => {
        noiseSweep(ctx, destination, start + at, 0.22, 0.085 - i * 0.02, {
          filterType: 'lowpass',
          startFrequency: 320,
          endFrequency: 120,
          q: 0.7,
          attack: 0.002,
          release: 0.18,
        });
      });
      [60, 64, 67, 72].forEach((midi, i) => {
        tone(ctx, destination, midiToHz(midi) * pitch, start + i * 0.1, 0.36, 0.06, {
          attack: 0.01,
          release: 0.24,
        });
      });
      [72, 76, 79, 84, 88].forEach((midi, i) => {
        const at = start + 0.55 + i * 0.025;
        const hz = midiToHz(midi) * pitch;
        tone(ctx, destination, hz, at, 1.9, 0.05, { attack: 0.05, release: 1.1 });
        tone(ctx, destination, hz * 2.005, at, 1.2, 0.011, { attack: 0.03, release: 0.9 });
      });
      [96, 100, 103].forEach((midi, i) => {
        tone(ctx, destination, midiToHz(midi) * pitch, start + 1.25 + i * 0.18, 0.55, 0.02, { attack: 0.004, release: 0.45 });
      });
      break;
    }
    case 'unlock': {
      noiseSweep(ctx, destination, start, 0.28, 0.09, {
        filterType: 'bandpass',
        startFrequency: 600,
        endFrequency: 2400,
        q: 0.6,
        attack: 0.03,
        release: 0.2,
      });
      [67, 71, 74, 79].forEach((midi, i) => {
        tone(ctx, destination, midiToHz(midi) * pitch, start + 0.18 + i * 0.1, 0.5, 0.06, { attack: 0.004, release: 0.4 });
      });
      tone(ctx, destination, 1568 * pitch, start + 0.58, 0.9, 0.025, { attack: 0.003, release: 0.8 });
      break;
    }
    default:
      return false;
  }
  return true;
}

function scheduleMusicTone(ctx, destination, frequency, start, duration, peak, options = {}) {
  tone(ctx, destination, frequency, start, duration, peak, options);
}

function scheduleMusicStep(ctx, destination, theme, step, time) {
  const beatLength = 60 / theme.bpm;
  const position = step % 32;
  const bar = Math.floor(position / 8);
  const beatStep = position % 8;
  const chord = theme.chords[bar];
  const chordTone = [0, 2, 1, 2, 0, 2, 1, 2][beatStep];
  const octave = [12, 19, 16, 19, 12, 19, 16, 19][beatStep];
  const noteMidi = theme.root + chord[chordTone] + octave;
  const noteHz = midiToHz(noteMidi);
  const noteDuration = beatLength * (theme.bell ? 0.92 : 0.7);

  if (theme.bell) {
    scheduleMusicTone(ctx, destination, noteHz, time, noteDuration, 0.068, {
      attack: 0.003,
      release: noteDuration * 0.82,
    });
    scheduleMusicTone(ctx, destination, noteHz * 2.01, time, noteDuration * 0.82, 0.016, {
      attack: 0.002,
      release: noteDuration * 0.74,
    });
    scheduleMusicTone(ctx, destination, noteHz * 3.01, time, noteDuration * 0.62, 0.006, {
      attack: 0.002,
      release: noteDuration * 0.54,
    });
  } else {
    scheduleMusicTone(ctx, destination, noteHz, time, noteDuration, 0.072 * theme.warmth, {
      type: 'triangle',
      attack: 0.004,
      release: noteDuration * 0.8,
    });
    scheduleMusicTone(ctx, destination, noteHz * 2, time, noteDuration * 0.72, 0.013, {
      attack: 0.003,
      release: noteDuration * 0.63,
    });
    scheduleMusicTone(ctx, destination, noteHz * 3, time, noteDuration * 0.48, 0.006, {
      attack: 0.002,
      release: noteDuration * 0.4,
    });
  }

  if (beatStep === 0) {
    chord.forEach((interval, voice) => {
      const padMidi = theme.root - 12 + interval;
      const padHz = midiToHz(padMidi);
      const padDuration = beatLength * 4.05;
      scheduleMusicTone(ctx, destination, padHz, time, padDuration, 0.009 * theme.warmth, {
        type: theme.bell ? 'sine' : 'triangle',
        attack: 0.16,
        release: 0.42,
        detune: voice === 1 ? -3 : voice === 2 ? 3 : 0,
      });
    });
  }

  if (beatStep === 0 || beatStep === 4) {
    const bassMidi = theme.root - 12 + chord[0];
    scheduleMusicTone(ctx, destination, midiToHz(bassMidi), time, beatLength * 0.8, 0.025, {
      endFrequency: midiToHz(bassMidi - 7),
      attack: 0.006,
      release: beatLength * 0.58,
    });
    if (theme.drums) {
      scheduleMusicTone(ctx, destination, 104, time, 0.12, 0.022, {
        endFrequency: 54,
        attack: 0.002,
        release: 0.095,
      });
    }
  }

  if (theme.drums && beatStep % 2 === 1) {
    noiseSweep(ctx, destination, time, 0.045, 0.012, {
      filterType: 'highpass',
      startFrequency: 5600,
      endFrequency: 3900,
      q: 0.45,
      attack: 0.001,
      release: 0.04,
    });
  }
}

export function scheduleMusic(ctx, destination, themeIdx, startTime = ctx.currentTime, duration = 8) {
  const theme = THEMES[clamp(Math.floor(Number(themeIdx) || 0), 0, THEMES.length - 1)];
  const beatLength = 60 / theme.bpm;
  const endTime = startTime + Math.max(0, duration);
  const stepLength = beatLength / 2;
  let step = 0;
  for (let time = startTime; time < endTime; time += stepLength) {
    scheduleMusicStep(ctx, destination, theme, step, time);
    step += 1;
  }
}

function makeImpulseResponse(ctx) {
  const duration = 1.2;
  const length = Math.ceil(ctx.sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      const progress = i / length;
      data[i] = (Math.random() * 2 - 1) * (1 - progress) ** 3.2 * 0.22;
    }
  }
  return impulse;
}

export class AudioEngine {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._musicBus = null;
    this._sfxBus = null;
    this._muted = false;
    this._tracks = new Set();
    this._activeTheme = null;
    this._lastPlayed = new Map();
    this._unlocking = null;
  }

  get muted() {
    return this._muted;
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    if (!this._masterGain || !this._ctx) return;
    const now = this._ctx.currentTime;
    const gain = this._masterGain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(this._muted ? 0.0001 : 1, now + 0.08);
  }

  async unlock() {
    if (this._unlocking) return this._unlocking;
    this._unlocking = this._createContext();
    try {
      return await this._unlocking;
    } finally {
      this._unlocking = null;
    }
  }

  async _createContext() {
    if (!this._ctx) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) return false;
      const ctx = new Context();
      this._ctx = ctx;

      const master = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-18, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(12, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.24, ctx.currentTime);
      master.gain.value = this._muted ? 0.0001 : 1;
      master.connect(compressor);
      compressor.connect(ctx.destination);

      const musicBus = ctx.createGain();
      musicBus.gain.value = 0.22;
      musicBus.connect(master);
      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.7;
      sfxBus.connect(master);

      const convolver = ctx.createConvolver();
      convolver.buffer = makeImpulseResponse(ctx);
      const reverbGain = ctx.createGain();
      reverbGain.gain.value = 0.1;
      convolver.connect(reverbGain);
      reverbGain.connect(master);
      const musicSend = ctx.createGain();
      musicSend.gain.value = 0.045;
      musicBus.connect(musicSend);
      musicSend.connect(convolver);
      const sfxSend = ctx.createGain();
      sfxSend.gain.value = 0.055;
      sfxBus.connect(sfxSend);
      sfxSend.connect(convolver);

      this._masterGain = master;
      this._musicBus = musicBus;
      this._sfxBus = sfxBus;
    }

    if (this._ctx.state === 'suspended') await this._ctx.resume();
    return true;
  }

  startMusic(themeIdx) {
    if (!this._ctx || !this._musicBus) return false;
    const themeIndex = clamp(Math.floor(Number(themeIdx) || 0), 0, THEMES.length - 1);
    const current = [...this._tracks].find((track) => !track.fading && track.themeIdx === themeIndex);
    if (current) return true;

    const now = this._ctx.currentTime;
    for (const track of this._tracks) this._fadeTrack(track, 0, 1);

    const trackGain = this._ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.linearRampToValueAtTime(1, now + 1);
    trackGain.connect(this._musicBus);
    const track = {
      gain: trackGain,
      themeIdx: themeIndex,
      nextStep: 0,
      startTime: now + 0.035,
      fading: false,
      timer: null,
      cleanupTimer: null,
    };
    track.nextTime = track.startTime;
    this._tracks.add(track);
    this._activeTheme = themeIndex;
    const theme = THEMES[themeIndex];
    const stepLength = 60 / theme.bpm / 2;
    const scheduleAhead = () => {
      if (track.fading || !this._ctx) return;
      const horizon = this._ctx.currentTime + 0.14;
      while (track.nextTime < horizon) {
        scheduleMusicStep(this._ctx, track.gain, theme, track.nextStep, track.nextTime);
        track.nextStep += 1;
        track.nextTime = track.startTime + track.nextStep * stepLength;
      }
    };
    scheduleAhead();
    track.timer = globalThis.setInterval(scheduleAhead, 25);
    return true;
  }

  _fadeTrack(track, target, seconds) {
    if (track.fading && target === 0) return;
    track.fading = target === 0;
    if (track.timer !== null) {
      globalThis.clearInterval(track.timer);
      track.timer = null;
    }
    const now = this._ctx.currentTime;
    const gain = track.gain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(target === 0 ? 0.0001 : target, now + seconds);
    if (target === 0) {
      track.cleanupTimer = globalThis.setTimeout(() => {
        track.gain.disconnect();
        this._tracks.delete(track);
        if (this._tracks.size === 0) this._activeTheme = null;
      }, (seconds + 0.1) * 1000);
    }
  }

  stopMusic() {
    for (const track of this._tracks) this._fadeTrack(track, 0, 0.28);
    this._activeTheme = null;
  }

  duckMusic(seconds = 1.2) {
    if (!this._musicBus || !this._ctx) return;
    const now = this._ctx.currentTime;
    const gain = this._musicBus.gain;
    const currentValue = gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(currentValue, now);
    gain.linearRampToValueAtTime(0.22 * 0.4, now + 0.08);
    gain.setValueAtTime(0.22 * 0.4, now + 0.08 + Math.max(0, Number(seconds) || 0));
    gain.linearRampToValueAtTime(0.22, now + 0.43 + Math.max(0, Number(seconds) || 0));
  }

  play(name, opts = {}) {
    if (!this._ctx || !this._sfxBus || !SOUND_NAMES.includes(name)) return false;
    const now = globalThis.performance ? globalThis.performance.now() : Date.now();
    const last = this._lastPlayed.get(name);
    if (last !== undefined && now - last < 40) return false;
    this._lastPlayed.set(name, now);
    const pitchMultiplier = 1 + (Math.random() * 0.06 - 0.03);
    return renderSound(this._ctx, this._sfxBus, name, { ...opts, pitchMultiplier });
  }
}
