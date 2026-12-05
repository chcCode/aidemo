(function () {
  'use strict';

  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  const storageKey = 'qingque-sound';
  let enabled = true;
  let context;
  let output;
  let noise;
  let resuming;

  try { enabled = localStorage.getItem(storageKey) !== 'off'; } catch {}

  function unlock() {
    if (!enabled || !Audio) return;
    try {
      if (!context) {
        context = new Audio();
        output = context.createGain();
        output.gain.value = 0.6;
        output.connect(context.destination);
      }
      if (context.state !== 'running' && !resuming) {
        resuming = context.resume().catch(() => {}).finally(() => { resuming = null; });
      }
    } catch {
      // Unsupported or blocked audio must not interrupt the game.
    }
  }

  function setEnabled(value) {
    enabled = value;
    if (output) output.gain.value = enabled ? 0.6 : 0;
    try { localStorage.setItem(storageKey, enabled ? 'on' : 'off'); } catch {}
  }

  function voice(source, time, duration, volume, target = source) {
    const level = context.createGain();
    level.gain.setValueAtTime(0.001, time);
    level.gain.exponentialRampToValueAtTime(volume, time + Math.min(0.008, duration / 3));
    level.gain.exponentialRampToValueAtTime(0.001, time + duration);
    target.connect(level).connect(output);
    source.onended = () => {
      source.disconnect();
      if (target !== source) target.disconnect();
      level.disconnect();
    };
    source.start(time);
    source.stop(time + duration);
  }

  function tone(time, duration, from, to = from, volume = 0.16, wave = 'sine') {
    const note = context.createOscillator();
    note.type = wave;
    note.frequency.setValueAtTime(from, time);
    note.frequency.exponentialRampToValueAtTime(to, time + duration);
    voice(note, time, duration, volume);
  }

  function rustle(time, duration, pitch, volume) {
    if (!noise) {
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.5), context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = pitch;
    source.connect(filter);
    voice(source, time, duration, volume, filter);
  }

  const cues = {
    select(t) { tone(t, 0.064, 720, 1050, 0.12, 'triangle'); },
    deselect(t) { tone(t, 0.058, 625, 425, 0.1, 'triangle'); },
    deal(t) {
      for (let i = 0; i < 4; i++) rustle(t + i * 0.045, 0.045, 1900 + i * 280, 0.24);
      tone(t + 0.15, 0.09, 390, 510);
    },
    play(t) {
      rustle(t, 0.09, 2800, 0.36);
      tone(t + 0.012, 0.09, 235, 110, 0.18, 'triangle');
    },
    pass(t) { tone(t, 0.12, 340, 218, 0.11, 'triangle'); },
    bid(t) {
      tone(t, 0.12, 392);
      tone(t + 0.07, 0.16, 587);
    },
    bomb(t) {
      rustle(t, 0.32, 800, 0.64);
      tone(t, 0.31, 128, 45, 0.42, 'triangle');
      tone(t + 0.055, 0.15, 326, 115, 0.13);
    },
    rocket(t) {
      tone(t, 0.18, 220, 880, 0.15, 'triangle');
      cues.bomb(t + 0.14);
    },
    capture(t) {
      tone(t, 0.12, 660, 660, 0.1);
      tone(t + 0.075, 0.15, 880, 880, 0.12);
    },
    win(t) {
      [523, 659, 784, 1047].forEach((pitch, i) => tone(t + i * 0.085, 0.24, pitch));
    },
    lose(t) {
      [440, 349, 294].forEach((pitch, i) => tone(t + i * 0.11, 0.2, pitch, pitch, 0.12));
    }
  };

  function play(name, delay = 0) {
    if (!enabled || !context) return;
    const sound = () => {
      if (enabled && context.state === 'running') cues[name]?.(context.currentTime + 0.008 + delay);
    };
    if (context.state === 'running') sound();
    else if (resuming) resuming.then(sound);
  }

  globalThis.DdzAudio = { available: Boolean(Audio), isEnabled: () => enabled, setEnabled, unlock, play };
})();
