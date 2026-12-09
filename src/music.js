// Soft ambient background music, generated live in the browser (no audio files,
// nothing to download): slow warm pad chords that drift from one to the next,
// with the odd quiet bell note, all in a large soft reverb.
//
//   const music = createAmbientMusic();
//   music.start();          // must be called from a click/tap (browser autoplay rules)
//   music.setMuted(true);   // fades out and pauses; false fades back in

const VOLUME = 0.75;     // 75% of the device's volume…
const LEVEL = 0.32;      // …applied to a mix that is already quiet and soft

// D major-ish, dreamy and unresolved: Dmaj9 → Bm11 → Gmaj9 → Aadd9 (MIDI notes)
const CHORDS = [
  [50, 57, 61, 64, 66],
  [47, 54, 57, 62, 64],
  [43, 50, 54, 57, 62],
  [45, 52, 57, 59, 64],
];
const BELLS = [74, 76, 78, 81, 83, 86, 88]; // D major pentatonic, high
const CHORD_SECONDS = 11;

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createAmbientMusic() {
  let ctx = null, master = null, bus = null, reverb = null, meter = null;
  let timer = null, nextChord = 0, chordIndex = 0, nextBell = 0;
  let muted = false, started = false;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    // a gentle limiter so overlapping chords never get loud
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    // a meter on the final output (used only to check the level while developing)
    meter = ctx.createAnalyser();
    meter.fftSize = 2048;
    comp.connect(meter);

    // big soft reverb from a decaying noise impulse
    reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 5, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    reverb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.55;
    reverb.connect(wet).connect(master);
    bus = ctx.createGain(); bus.gain.value = 0.5; // the dry signal
    bus.connect(master);
  }

  // one pad note: two slightly detuned soft oscillators through a warm low-pass filter
  function padNote(midi, t, dur) {
    const f = midiHz(midi);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.05, t + 3.5);              // slow swell in
    env.gain.setValueAtTime(0.05, t + dur - 1);
    env.gain.linearRampToValueAtTime(0, t + dur + 4.5);            // long fade, overlapping the next chord
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.Q.value = 0.4;
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.linearRampToValueAtTime(1100 + Math.random() * 500, t + dur / 2);
    filter.frequency.linearRampToValueAtTime(600, t + dur + 4.5);
    filter.connect(env);
    env.connect(bus); env.connect(reverb);
    for (const [type, detune] of [['triangle', -6], ['sine', 7]]) {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = f; o.detune.value = detune;
      o.connect(filter);
      o.start(t); o.stop(t + dur + 5);
    }
  }

  // a quiet bell: a sine with a soft overtone, quick attack, long fade, mostly reverb
  function bell(midi, t) {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.035, t + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 4);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) { pan.pan.value = Math.random() * 1.2 - 0.6; env.connect(pan); pan.connect(reverb); pan.connect(bus); }
    else { env.connect(reverb); env.connect(bus); }
    for (const [mult, gain] of [[1, 1], [2.01, 0.25]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = midiHz(midi) * mult; g.gain.value = gain;
      o.connect(g).connect(env);
      o.start(t); o.stop(t + 4.2);
    }
  }

  // schedule a little ahead of time, a few times a second
  function tick() {
    const now = ctx.currentTime;
    while (nextChord < now + 1) {
      for (const m of CHORDS[chordIndex % CHORDS.length]) padNote(m, nextChord, CHORD_SECONDS);
      chordIndex++;
      nextChord += CHORD_SECONDS;
    }
    while (nextBell < now + 1) {
      bell(BELLS[Math.floor(Math.random() * BELLS.length)], nextBell);
      nextBell += 3 + Math.random() * 6;
    }
  }

  function fadeTo(v, seconds) {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(v, t + seconds);
  }

  function play() {
    ctx.resume();
    const t = ctx.currentTime;
    if (nextChord < t) { nextChord = t + 0.1; nextBell = t + 4; }
    tick();
    clearInterval(timer);
    timer = setInterval(tick, 250);
    fadeTo(VOLUME * LEVEL, 3);
  }

  function pause() {
    fadeTo(0, 0.6);
    clearInterval(timer);
    timer = null;
    setTimeout(() => { if (muted || document.hidden) ctx.suspend(); }, 700);
  }

  // quiet while the tab is in the background
  document.addEventListener('visibilitychange', () => {
    if (!started || muted) return;
    if (document.hidden) pause(); else play();
  });

  return {
    /** Start playing (call from a click or tap). Does nothing if muted. */
    start() {
      if (started) return;
      started = true;
      try { build(); } catch { return; } // no Web Audio: stay silent
      if (!muted) play();
    },
    get muted() { return muted; },
    /** For checking in development: the audio state and current loudness setting. */
    get debug() {
      if (!ctx) return null;
      const buf = new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(buf);
      const peak = buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      return { state: ctx.state, gain: +master.gain.value.toFixed(3), outputPeak: +peak.toFixed(4) };
    },
    setMuted(m) {
      muted = m;
      if (!started) return;
      if (m) pause(); else play();
    },
  };
}
