// Soft ambient background music, made in the browser (no audio files to download):
// slow warm pad chords drifting from one to the next, with the odd quiet bell note,
// all in a large soft reverb.
//
// It is rendered ONCE, in the background, into a 44-second loop that joins up
// seamlessly, and then simply played back. Synthesising it live (a dozen tones, filters
// and a big reverb, recalculated non-stop) was too much for phones while they also draw
// the 3D gallery: the sound would stutter and crackle. Playback costs almost nothing.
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
const LOOP_SECONDS = CHORD_SECONDS * CHORDS.length; // one full pass through the chords
const TAIL_SECONDS = 8;     // fades and reverb that spill past the loop end (folded back to the start)
const RATE = 32000;         // plenty for soft pads and bells, and lighter on memory

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Render the loop (resolves to an AudioBuffer that can play on repeat with no seam). */
export async function renderLoop() {
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const frames = Math.round((LOOP_SECONDS + TAIL_SECONDS) * RATE);
  const ctx = new Offline(2, frames, RATE);

  // a gentle limiter so overlapping chords never get loud
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 4;
  comp.connect(ctx.destination);
  // soft reverb from a decaying noise impulse
  const reverb = ctx.createConvolver();
  const irLen = Math.round(RATE * 3.5), ir = ctx.createBuffer(2, irLen, RATE);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3);
  }
  reverb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.55;
  reverb.connect(wet).connect(comp);
  const bus = ctx.createGain(); bus.gain.value = 0.5; // the dry signal
  bus.connect(comp);

  // one pad note: two slightly detuned soft oscillators through a warm low-pass filter
  const padNote = (midi, t, dur) => {
    const f = midiHz(midi);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.05, t + 3.5);       // slow swell in
    env.gain.setValueAtTime(0.05, t + dur - 1);
    env.gain.linearRampToValueAtTime(0, t + dur + 4.5);     // long fade, overlapping the next chord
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
  };

  // a quiet bell: a sine with a soft overtone, quick attack, long fade, mostly reverb
  const bell = (midi, t) => {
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
  };

  CHORDS.forEach((chord, k) => { for (const m of chord) padNote(m, k * CHORD_SECONDS, CHORD_SECONDS); });
  for (let t = 1 + Math.random() * 3; t < LOOP_SECONDS; t += 3 + Math.random() * 6) {
    bell(BELLS[Math.floor(Math.random() * BELLS.length)], t);
  }

  const rendered = await ctx.startRendering();
  // Fold the tail (the last chord fading out, reverb ringing on) back onto the start, so
  // the loop's end flows straight into its beginning with no seam
  const loopFrames = Math.round(LOOP_SECONDS * RATE);
  const out = ctx.createBuffer(2, loopFrames, RATE);
  for (let ch = 0; ch < 2; ch++) {
    const src = rendered.getChannelData(ch), dst = out.getChannelData(ch);
    dst.set(src.subarray(0, loopFrames));
    for (let i = loopFrames; i < src.length; i++) dst[i - loopFrames] += src[i];
  }
  return out;
}

export function createAmbientMusic() {
  let ctx = null, master = null, meter = null, source = null;
  let muted = false, started = false;
  // Render the loop in the background while the start screen is up (it takes a few
  // seconds on a phone), so it's ready by the time "Enter gallery" is clicked
  let loop = null;
  const getLoop = () => (loop ||= renderLoop());
  setTimeout(() => { getLoop().catch(() => {}); }, 1500);

  function build() {
    // 'playback' asks for larger audio buffers: a little more delay, far fewer dropouts
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'playback' });
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    // a meter on the final output (used only to check the level while developing)
    meter = ctx.createAnalyser();
    meter.fftSize = 2048;
    master.connect(meter);

    getLoop().then((buffer) => {
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(master);
      source.start();
      if (!muted && !document.hidden) play();
    }).catch(() => { /* couldn't render: stay silent */ });
  }

  function fadeTo(v, seconds) {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(v, t + seconds);
  }

  function play() {
    ctx.resume();
    if (source) fadeTo(VOLUME * LEVEL, 3); // (until the loop is ready, there's nothing to fade in yet)
  }

  function pause() {
    fadeTo(0, 0.6);
    setTimeout(() => { if (muted || document.hidden) ctx.suspend(); }, 700);
  }

  // quiet while the tab is in the background
  document.addEventListener('visibilitychange', () => {
    if (!started || muted) return;
    if (document.hidden) pause(); else play();
  });

  return {
    /** Start (call from a click or tap). The loop is rendered first, then fades in. */
    start() {
      if (started) return;
      started = true;
      try { build(); } catch { return; } // no Web Audio: stay silent
      if (!muted) ctx.resume(); // unlock audio while we still have the click
    },
    get muted() { return muted; },
    /** For checking in development: the audio state and current loudness setting. */
    get debug() {
      if (!ctx) return null;
      const buf = new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(buf);
      const peak = buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      return { state: ctx.state, ready: !!source, gain: +master.gain.value.toFixed(3), outputPeak: +peak.toFixed(4) };
    },
    setMuted(m) {
      muted = m;
      if (!started) return;
      if (m) pause(); else play();
    },
  };
}
