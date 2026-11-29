import { getDimensionPalette, TUNING } from '../tuning.ts';

export type MusicMode = 'ready' | 'playing' | 'dead';

interface PooledPluckVoice {
  osc: OscillatorNode;
  gain: GainNode;
  zone: -1 | 0 | 1;
  freeAt: number;
}

interface PooledShardVoice {
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  gainA: GainNode;
  gainB: GainNode;
  freeAt: number;
}

interface ActiveVoice {
  startedAt: number;
  stopAt: number;
  gain: GainNode;
  auxGain?: GainNode;
  nodes: AudioScheduledSourceNode[];
}

function makeSoftClipCurve(ceiling: number, samples = 2049): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = ceiling * Math.tanh((x * 1.4) / ceiling);
  }
  return curve;
}

function makeHarmonicDriveCurve(drive = 3.4, samples = 1025): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    // Slight even-order asymmetry + tanh saturation yields rich 2nd & 3rd harmonics (180-270 Hz phone punch)
    curve[i] = Math.tanh((x + 0.14 * x * x) * drive);
  }
  return curve;
}

function setParamRate(param: AudioParam, rate: AutomationRate): void {
  try {
    param.automationRate = rate;
  } catch {
    // Fallback gracefully on implementations that lock AudioParam automationRate
  }
}

/**
 * Create a zero-trig, mono-safe stereo pan bus using a shared ChannelMergerNode(2).
 * Avoids StereoPannerNode trigonometric per-quantum overhead while maintaining exact
 * mono-sum unity gain (L + R = 1.0) on phone speakers and lush width on headphones.
 */
function createStereoFeed(
  ctx: BaseAudioContext,
  merger: ChannelMergerNode,
  leftGainVal: number,
  rightGainVal: number,
  now: number,
): GainNode {
  const input = ctx.createGain();
  input.gain.setValueAtTime(1, now);
  input.channelCount = 1;
  input.channelCountMode = 'explicit';

  const gL = ctx.createGain();
  gL.gain.setValueAtTime(leftGainVal, now);
  gL.channelCount = 1;
  gL.channelCountMode = 'explicit';

  const gR = ctx.createGain();
  gR.gain.setValueAtTime(rightGainVal, now);
  gR.channelCount = 1;
  gR.channelCountMode = 'explicit';

  input.connect(gL);
  input.connect(gR);
  gL.connect(merger, 0, 0);
  gR.connect(merger, 0, 1);
  return input;
}

/**
 * Generate a 2-second loopable pink-noise AudioBuffer once at boot (C3.4).
 * Applies a 40ms boundary crossfade so looping never introduces a sample click.
 */
function createPinkNoiseBuffer(ctx: BaseAudioContext, durationS: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1024, Math.floor(sampleRate * durationS));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  let seed = 0x517cc1b7;
  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < length; i++) {
    const white = nextRand();
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
    data[i] = Math.max(-0.9, Math.min(0.9, pink));
  }

  const fadeSamples = Math.min(Math.floor(sampleRate * 0.04), Math.floor(length / 4));
  for (let i = 0; i < fadeSamples; i++) {
    const w = i / fadeSamples;
    data[i] = data[i] * w + data[length - fadeSamples + i] * (1 - w);
  }
  return buffer;
}

// Warm filtered 16-step Lydian melodic pulse arpeggio (Stage 2+ = 8ths, Stage 3+ = full 16ths)
const D1_PULSE_ARP: readonly number[] = [0, 4, 2, 7, 4, 6, 2, 5, 0, 4, 3, 7, 4, 6, 5, 4];
const D2_PULSE_ARP: readonly number[] = [0, 4, 6, 7, 3, 7, 4, 2, 0, 5, 6, 7, 4, 6, 7, 5];

// Soaring Stage-4 (450m -> 600m Portal Crescendo) celestial top-octave hook
const D1_CRESCENDO_MOTIF: readonly number[] = [
  4, -1, -1, 6, -1, -1, 7, -1, -1, -1, 6, -1, 4, -1, 2, -1,
  3, -1, -1, 4, -1, -1, 7, -1, -1, -1, 5, -1, 4, -1, -1, -1,
  2, -1, -1, 4, -1, -1, 6, -1, -1, -1, 7, -1, 6, -1, 4, -1,
  5, -1, -1, 4, -1, -1, 6, -1, -1, -1, 7, -1, -1, -1, -1, -1,
];

const D2_CRESCENDO_MOTIF: readonly number[] = [
  4, -1, 6, -1, 7, -1, -1, 6, -1, 4, -1, -1, 2, -1, -1, -1,
  3, -1, 4, -1, 7, -1, -1, 5, -1, 4, -1, 3, 4, -1, -1, -1,
  2, -1, 4, -1, 6, -1, -1, 7, -1, 6, -1, 4, 5, -1, -1, -1,
  6, -1, 7, -1, 4, -1, 6, -1, 7, -1, -1, -1, -1, -1, -1, -1,
];

/**
 * Cushion Acoustic Web Audio Engine + D012 Escalating Dynamic Melodic Pulse (118–124 BPM).
 * 100% procedural, zero external files, zero per-note/per-contact AudioNode allocation.
 * - Warm, non-harsh driving melodic pulse (every melodic layer warm low-pass filtered + stereo room bloom).
 * - Dynamically layers intensity across 0m -> 600m:
 *     0–150m: Warm driving chord pad + rolling sub-bass + pillowy kick
 *   150–300m: Silky offbeat shaker + warm brushed clap/snare + melodic 8th pulse
 *   300–450m: Full flowing 16th-note stereo filtered arpeggio bloom
 *   450–600m: Soaring celestial harmonic crescendo approaching the Dimensional Portal
 * - Preserves all SFX: cushioned marimba plucks, shard chimes, milestone chimes, and ~1.0s stereo crash echo w/ 80ms duck.
 */
export class CushionAudioEngine {
  private ctx: BaseAudioContext | null = null;
  private isOffline = false;
  private grooveBus: GainNode | null = null;
  private melodyBus: GainNode | null = null;
  private musicWarmLp: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private sfxLeftBus: GainNode | null = null;
  private sfxRightBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private harmonicShaperCurve = makeHarmonicDriveCurve(3.4);

  private pinkBuffer: AudioBuffer | null = null;
  private shimmerGain: GainNode | null = null;
  private shimmerFilter: BiquadFilterNode | null = null;
  private shimmerSource: AudioBufferSourceNode | null = null;

  // D012 Dynamic Escalating Melodic Pulse Voices (100% pre-allocated zero-GC!)
  private padOscs: OscillatorNode[] = [];
  private bassOsc: OscillatorNode | null = null;
  private bassGain: GainNode | null = null;
  private arpOsc: OscillatorNode | null = null;
  private arpGain: GainNode | null = null;
  private leadOsc: OscillatorNode | null = null;
  private leadGain: GainNode | null = null;

  private kickOsc: OscillatorNode | null = null;
  private kickGain: GainNode | null = null;
  private clapSource: AudioBufferSourceNode | null = null;
  private clapGain: GainNode | null = null;
  private shakerSource: AudioBufferSourceNode | null = null;
  private shakerGain: GainNode | null = null;
  private musicSpaceNodes: AudioNode[] = [];

  private seqTimer: ReturnType<typeof setInterval> | null = null;
  private seqStep = 0;
  private nextStepTimeS = 0;
  private padChordIdx = 0;
  private musicMode: MusicMode = 'ready';
  private progressNorm = 0; // 0..1 (0m -> 600m dynamic escalation!)

  // Pre-allocated zero-GC SFX voice pools (C3.2, §3.5)
  private pluckPool: PooledPluckVoice[] = [];
  private shardVoice: PooledShardVoice | null = null;
  private crashEchoIn: GainNode | null = null;
  private crashEchoDuckGain: GainNode | null = null;
  private crashEchoNodes: AudioNode[] = [];
  private crashVoice: ActiveVoice | null = null;
  private portalVoice: ActiveVoice | null = null;
  private newRecordVoice: ActiveVoice | null = null;
  private lastPluckTimeS = -10;
  private lastContactTimeS = -10;
  private scaleStep = 0;
  private surfApexStep = 0;

  // Two-flag + unlock compliance state machine (C3.5, C4)
  private audioEnabled = true;
  private paused = false;
  private userUnlocked = false;
  private dimensionId: 1 | 2 = 1;

  constructor(initialAudioEnabled = true, externalCtx?: BaseAudioContext) {
    this.audioEnabled = initialAudioEnabled;
    if (externalCtx) {
      this.ctx = externalCtx;
      this.isOffline =
        typeof OfflineAudioContext !== 'undefined' &&
        externalCtx instanceof OfflineAudioContext;
      this.userUnlocked = true;
      this.buildGraph(externalCtx);
    }
  }

  get effectiveAudio(): boolean {
    return this.audioEnabled && !this.paused && this.userUnlocked;
  }

  get state(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  setDimension(id: 1 | 2, atTime?: number): void {
    const changed = this.dimensionId !== id;
    this.dimensionId = id;
    this.scaleStep = 0;
    this.surfApexStep = 0;
    if (changed) {
      this.padChordIdx = 0;
      this.seqStep = 0;
    }
    this.updatePadChord(atTime);
  }

  /**
   * Feed normalized level distance (0..1 for 0m -> 600m) so the 118-124 BPM melodic pulse
   * smoothly opens its warm analog filter and layers driving percussion/arps into the Portal!
   */
  setProgress(progress01: number, atTime?: number): void {
    const clamped = Math.max(0, Math.min(1, progress01));
    this.progressNorm = clamped;
    if (!this.ctx || !this.musicWarmLp) return;
    const t = atTime ?? this.ctx.currentTime;
    // Smooth non-harsh warmth opening: 1450 Hz at 0m -> 2250 Hz approaching 600m Portal
    const cutoffHz = 1450 + clamped * 800;
    this.musicWarmLp.frequency.setTargetAtTime(cutoffHz, t, 0.25);
  }

  /**
   * Dynamically adapt music mix to gameplay phase:
   * - 'ready': warm stereo pad + subtle inviting pulse
   * - 'playing': full 118-124 BPM escalating melodic pulse
   * - 'dead': groove ducks over 80ms so the echoing crystalline crash tail shines cleanly
   */
  setMusicMode(mode: MusicMode, atTime?: number): void {
    this.musicMode = mode;
    if (!this.ctx || !this.grooveBus || !this.melodyBus) return;
    const t = atTime ?? this.ctx.currentTime;
    const grooveTarget = mode === 'playing' ? 1.0 : mode === 'ready' ? 0.22 : 0.0;
    const melodyTarget = mode === 'dead' ? 0.28 : 1.0;

    this.grooveBus.gain.cancelScheduledValues(t);
    this.grooveBus.gain.setTargetAtTime(grooveTarget, t, mode === 'dead' ? 0.024 : 0.14);

    this.melodyBus.gain.cancelScheduledValues(t);
    this.melodyBus.gain.setTargetAtTime(melodyTarget, t, mode === 'dead' ? 0.055 : 0.18);
  }

  setPlatformAudioEnabled(enabled: boolean): void {
    this.audioEnabled = enabled;
    this.syncPlaybackState();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncPlaybackState();
  }

  /** Unlock on pointerdown AND pointerup/click (C3.5 WebKit quirk). */
  unlock(): void {
    this.userUnlocked = true;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.isOffline = false;
      this.buildGraph(this.ctx);
      this.setMusicMode(this.musicMode);
      this.setProgress(this.progressNorm);
    }
    this.syncPlaybackState();
  }

  private syncPlaybackState(): void {
    if (!this.ctx || this.isOffline) return;
    const liveCtx = this.ctx as AudioContext;
    if (this.effectiveAudio) {
      if (liveCtx.state === 'suspended') {
        void liveCtx.resume().catch(() => {});
      }
      if (this.nextStepTimeS < liveCtx.currentTime - 0.1) {
        this.nextStepTimeS = liveCtx.currentTime + 0.04;
      }
      if (this.masterGain) {
        const now = liveCtx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(TUNING.AUDIO_MASTER_GAIN, now, 0.02);
      }
    } else {
      if (this.masterGain) {
        const now = liveCtx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0, now, 0.015);
      }
      if (liveCtx.state === 'running') {
        void liveCtx.suspend().catch(() => {});
      }
    }
  }

  private buildGraph(ctx: BaseAudioContext): void {
    const now = ctx.currentTime;

    const musicBus = ctx.createGain();
    musicBus.gain.setValueAtTime(0.56, now);

    const melodyBus = ctx.createGain();
    melodyBus.gain.setValueAtTime(1.0, now);
    melodyBus.connect(musicBus);

    const grooveBus = ctx.createGain();
    grooveBus.gain.setValueAtTime(this.isOffline ? 1.0 : 0.22, now);
    grooveBus.connect(musicBus);

    const sfxBus = ctx.createGain();
    sfxBus.gain.setValueAtTime(0.82, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(
      this.effectiveAudio ? TUNING.AUDIO_MASTER_GAIN : 0,
      now,
    );

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(TUNING.AUDIO_COMP_THRESHOLD_DB, now);
    compressor.knee.setValueAtTime(TUNING.AUDIO_COMP_KNEE_DB, now);
    compressor.ratio.setValueAtTime(TUNING.AUDIO_COMP_RATIO, now);
    compressor.attack.setValueAtTime(TUNING.AUDIO_COMP_ATTACK_S, now);
    compressor.release.setValueAtTime(TUNING.AUDIO_COMP_RELEASE_S, now);

    // Hard master ceiling (0.86 ~ -1.31 dBFS) guarantees <= -1.0 dBFS after 4x FIR reconstruction (C3.1)
    const softClipper = ctx.createWaveShaper();
    softClipper.curve = makeSoftClipCurve(Math.min(0.86, TUNING.AUDIO_CLIP_CEILING));
    softClipper.oversample = '4x';

    musicBus.connect(masterGain);
    sfxBus.connect(masterGain);
    masterGain.connect(compressor);
    compressor.connect(softClipper);
    softClipper.connect(ctx.destination);

    this.melodyBus = melodyBus;
    this.grooveBus = grooveBus;
    this.sfxBus = sfxBus;
    this.masterGain = masterGain;

    // Shared stereo matrix merger for sfxBus (zero StereoPannerNode trig math, mono-safe sum = 1.0)
    const sfxMerger = ctx.createChannelMerger(2);
    sfxMerger.connect(sfxBus);
    this.sfxLeftBus = createStereoFeed(ctx, sfxMerger, 0.68, 0.32, now);
    this.sfxRightBus = createStereoFeed(ctx, sfxMerger, 0.32, 0.68, now);

    // Custom PeriodicWaves baked once at boot (rich warm timbre, zero harsh aliasing)
    const pluckWave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0]),
      new Float32Array([0, 1.0, 0.28, 0.06]),
    );
    const shardWave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0]),
      new Float32Array([0, 1.0, 0.4, 0.14]),
    );
    const padWave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0, 0]),
      new Float32Array([0, 0.3, 1.0, 0.24, 0.08]),
    );
    const bassWave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0]),
      new Float32Array([0, 1.0, 0.42, 0.14]),
    );
    const arpWave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0]),
      new Float32Array([0, 1.0, 0.34, 0.1]),
    );
    const leadWave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0]),
      new Float32Array([0, 1.0, 0.22, 0.06]),
    );

    // Pre-generate 2s crossfaded pink-noise buffer once (C3.4)
    this.pinkBuffer = createPinkNoiseBuffer(ctx, TUNING.AUDIO_PINK_NOISE_DURATION_S);

    // Tactile calligraphic silk brush shimmer (650 Hz -> 1650 Hz tracking stroke velocity)
    const shimmerFilter = ctx.createBiquadFilter();
    shimmerFilter.type = 'bandpass';
    shimmerFilter.frequency.setValueAtTime(650, now);
    shimmerFilter.Q.setValueAtTime(2.3, now);
    shimmerFilter.channelCount = 1;
    shimmerFilter.channelCountMode = 'explicit';
    setParamRate(shimmerFilter.frequency, 'k-rate');
    setParamRate(shimmerFilter.Q, 'k-rate');

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0, now);
    shimmerGain.channelCount = 1;
    shimmerGain.channelCountMode = 'explicit';

    const shimmerSource = ctx.createBufferSource();
    shimmerSource.buffer = this.pinkBuffer;
    shimmerSource.loop = true;
    shimmerSource.connect(shimmerFilter);
    shimmerFilter.connect(shimmerGain);
    shimmerGain.connect(sfxBus);
    shimmerSource.start(now);

    this.shimmerFilter = shimmerFilter;
    this.shimmerGain = shimmerGain;
    this.shimmerSource = shimmerSource;

    // Pre-allocate 6 persistent marimba/kalimba PeriodicWave pluck voices across L / C / R zones
    const zones: ReadonlyArray<-1 | 0 | 1> = [-1, -1, 0, 0, 1, 1];
    this.pluckPool = [];
    for (let i = 0; i < TUNING.AUDIO_PLUCK_MAX_VOICES; i++) {
      const zone = zones[i % zones.length];
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.channelCount = 1;
      gain.channelCountMode = 'explicit';

      const osc = ctx.createOscillator();
      osc.setPeriodicWave(pluckWave);
      osc.frequency.setValueAtTime(261.63, now);

      osc.connect(gain);
      const dest =
        zone < 0 ? this.sfxLeftBus : zone > 0 ? this.sfxRightBus : sfxBus;
      gain.connect(dest);
      osc.start(now);

      this.pluckPool.push({ osc, gain, zone, freeAt: 0 });
    }

    // Pre-allocate 1 persistent 2-oscillator stereo shard / milestone chime voice
    const oscA = ctx.createOscillator();
    oscA.setPeriodicWave(shardWave);
    oscA.frequency.setValueAtTime(587.33, now);
    const gainA = ctx.createGain();
    gainA.gain.setValueAtTime(0, now);
    gainA.channelCount = 1;
    gainA.channelCountMode = 'explicit';
    oscA.connect(gainA);
    gainA.connect(this.sfxLeftBus);
    oscA.start(now);

    const oscB = ctx.createOscillator();
    oscB.setPeriodicWave(shardWave);
    oscB.frequency.setValueAtTime(880, now);
    const gainB = ctx.createGain();
    gainB.gain.setValueAtTime(0, now);
    gainB.channelCount = 1;
    gainB.channelCountMode = 'explicit';
    oscB.connect(gainB);
    gainB.connect(this.sfxRightBus);
    oscB.start(now);

    this.shardVoice = { oscA, oscB, gainA, gainB, freeAt: 0 };

    // Persistent acyclic 4-tap mono-safe stereo ping-pong echo bus for Crash SFX (~0.95s–1.1s tail)
    const crashEchoIn = ctx.createGain();
    crashEchoIn.gain.setValueAtTime(1, now);
    crashEchoIn.channelCount = 1;
    crashEchoIn.channelCountMode = 'explicit';

    const echoPreLp = ctx.createBiquadFilter();
    echoPreLp.type = 'lowpass';
    echoPreLp.frequency.setValueAtTime(1750, now);
    echoPreLp.Q.setValueAtTime(0.65, now);
    echoPreLp.channelCount = 1;
    echoPreLp.channelCountMode = 'explicit';
    setParamRate(echoPreLp.frequency, 'k-rate');
    setParamRate(echoPreLp.Q, 'k-rate');
    crashEchoIn.connect(echoPreLp);

    const crashEchoDuckGain = ctx.createGain();
    crashEchoDuckGain.gain.setValueAtTime(0.55, now);
    crashEchoDuckGain.connect(sfxBus);

    const echoMerger = ctx.createChannelMerger(2);
    echoMerger.connect(crashEchoDuckGain);
    const echoLeft = createStereoFeed(ctx, echoMerger, 0.82, 0.18, now);
    const echoRight = createStereoFeed(ctx, echoMerger, 0.18, 0.82, now);

    const tapSpecs: ReadonlyArray<{ delayS: number; gain: number; side: 'L' | 'R' }> = [
      { delayS: 0.145, gain: 0.56, side: 'L' },
      { delayS: 0.215, gain: 0.36, side: 'R' },
      { delayS: 0.235, gain: 0.22, side: 'L' },
      { delayS: 0.295, gain: 0.12, side: 'R' },
    ];

    const echoNodes: AudioNode[] = [crashEchoIn, echoPreLp, crashEchoDuckGain, echoMerger, echoLeft, echoRight];
    let prevTap: AudioNode = echoPreLp;
    for (const spec of tapSpecs) {
      const delay = ctx.createDelay(0.4);
      delay.delayTime.setValueAtTime(spec.delayS, now);
      setParamRate(delay.delayTime, 'k-rate');
      delay.channelCount = 1;
      delay.channelCountMode = 'explicit';

      const tapGain = ctx.createGain();
      tapGain.gain.setValueAtTime(spec.gain, now);
      tapGain.channelCount = 1;
      tapGain.channelCountMode = 'explicit';

      prevTap.connect(delay);
      delay.connect(tapGain);
      tapGain.connect(spec.side === 'L' ? echoLeft : echoRight);

      prevTap = delay;
      echoNodes.push(delay, tapGain);
    }

    this.crashEchoIn = crashEchoIn;
    this.crashEchoDuckGain = crashEchoDuckGain;
    this.crashEchoNodes = echoNodes;

    // =========================================================================
    // D012 DYNAMIC 118–124 BPM ESCALATING MELODIC PULSE (Warm, Non-Harsh, Stereo)
    // =========================================================================

    // Shared warm analog LPF (opens 1450 Hz -> 2250 Hz across 0m..600m) + acyclic stereo room space
    const musicWarmLp = ctx.createBiquadFilter();
    musicWarmLp.type = 'lowpass';
    musicWarmLp.frequency.setValueAtTime(1450, now);
    musicWarmLp.Q.setValueAtTime(0.7, now);
    musicWarmLp.channelCount = 1;
    musicWarmLp.channelCountMode = 'explicit';
    setParamRate(musicWarmLp.frequency, 'k-rate');
    setParamRate(musicWarmLp.Q, 'k-rate');
    this.musicWarmLp = musicWarmLp;

    const musicDryMerger = ctx.createChannelMerger(2);
    musicDryMerger.connect(melodyBus);
    const musicLeft = createStereoFeed(ctx, musicDryMerger, 0.66, 0.34, now);
    const musicRight = createStereoFeed(ctx, musicDryMerger, 0.34, 0.66, now);
    musicWarmLp.connect(musicLeft);

    const spaceLp = ctx.createBiquadFilter();
    spaceLp.type = 'lowpass';
    spaceLp.frequency.setValueAtTime(1150, now);
    spaceLp.Q.setValueAtTime(0.6, now);
    spaceLp.channelCount = 1;
    spaceLp.channelCountMode = 'explicit';
    setParamRate(spaceLp.frequency, 'k-rate');
    musicWarmLp.connect(spaceLp);

    const spaceDelayL = ctx.createDelay(0.5);
    spaceDelayL.delayTime.setValueAtTime(0.19, now);
    setParamRate(spaceDelayL.delayTime, 'k-rate');
    spaceDelayL.channelCount = 1;
    spaceDelayL.channelCountMode = 'explicit';

    const spaceGainL = ctx.createGain();
    spaceGainL.gain.setValueAtTime(0.36, now);
    spaceGainL.channelCount = 1;
    spaceGainL.channelCountMode = 'explicit';

    const spaceDelayR = ctx.createDelay(0.5);
    spaceDelayR.delayTime.setValueAtTime(0.285, now);
    setParamRate(spaceDelayR.delayTime, 'k-rate');
    spaceDelayR.channelCount = 1;
    spaceDelayR.channelCountMode = 'explicit';

    const spaceGainR = ctx.createGain();
    spaceGainR.gain.setValueAtTime(0.26, now);
    spaceGainR.channelCount = 1;
    spaceGainR.channelCountMode = 'explicit';

    spaceLp.connect(spaceDelayL);
    spaceDelayL.connect(spaceGainL);
    spaceGainL.connect(musicRight);

    spaceDelayL.connect(spaceDelayR);
    spaceDelayR.connect(spaceGainR);
    spaceGainR.connect(musicLeft);

    this.musicSpaceNodes = [
      musicWarmLp,
      musicDryMerger,
      musicLeft,
      musicRight,
      spaceLp,
      spaceDelayL,
      spaceGainL,
      spaceDelayR,
      spaceGainR,
    ];

    // LAYER 1: Warm Stereo Breathing Chord Pad (3 voices through dedicated <= 850 Hz pad LPF)
    const padLp = ctx.createBiquadFilter();
    padLp.type = 'lowpass';
    padLp.frequency.setValueAtTime(Math.min(780, TUNING.AUDIO_PAD_LOWPASS_HZ), now);
    padLp.Q.setValueAtTime(0.75, now);
    setParamRate(padLp.frequency, 'k-rate');

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, now);
    padGain.gain.linearRampToValueAtTime(0.32, now + 0.5);
    padLp.connect(padGain);
    padGain.connect(melodyBus);

    const padMerger = ctx.createChannelMerger(2);
    padMerger.connect(padLp);
    const padL = createStereoFeed(ctx, padMerger, 0.68, 0.32, now);
    const padR = createStereoFeed(ctx, padMerger, 0.32, 0.68, now);

    const palette = getDimensionPalette(this.dimensionId);
    const chord = palette.padChordHz[0];
    const detunes = [-6, 5, -3];

    const padBusL = ctx.createGain();
    padBusL.gain.setValueAtTime(0.13, now);
    padBusL.channelCount = 1;
    padBusL.channelCountMode = 'explicit';
    padBusL.connect(padL);

    const padBusR = ctx.createGain();
    padBusR.gain.setValueAtTime(0.13, now);
    padBusR.channelCount = 1;
    padBusR.channelCountMode = 'explicit';
    padBusR.connect(padR);

    this.padOscs = [0, 1, 2].map((idx) => {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(padWave);
      osc.frequency.setValueAtTime((chord[idx] ?? chord[0]) * 0.5, now);
      osc.detune.setValueAtTime(detunes[idx] ?? 0, now);
      osc.connect(idx % 2 === 0 ? padBusL : padBusR);
      osc.start(now);
      return osc;
    });

    // LAYER 2: Warm Driving Rolling Pulse Bass (low-passed 520 Hz, centered, phone-audible!)
    const bassLp = ctx.createBiquadFilter();
    bassLp.type = 'lowpass';
    bassLp.frequency.setValueAtTime(520, now);
    bassLp.Q.setValueAtTime(0.75, now);
    bassLp.channelCount = 1;
    bassLp.channelCountMode = 'explicit';
    setParamRate(bassLp.frequency, 'k-rate');

    const bassOsc = ctx.createOscillator();
    bassOsc.setPeriodicWave(bassWave);
    bassOsc.frequency.setValueAtTime(chord[0] * 0.5, now);
    const bassGain = ctx.createGain();
    bassGain.gain.setValueAtTime(0, now);
    bassGain.channelCount = 1;
    bassGain.channelCountMode = 'explicit';
    bassOsc.connect(bassLp);
    bassLp.connect(bassGain);
    bassGain.connect(grooveBus);
    bassOsc.start(now);
    this.bassOsc = bassOsc;
    this.bassGain = bassGain;

    // LAYER 3: Warm Filtered Melodic Pulse Arpeggio (blooms through warm LPF + stereo room space!)
    const arpOsc = ctx.createOscillator();
    arpOsc.setPeriodicWave(arpWave);
    arpOsc.frequency.setValueAtTime(palette.scaleHz[0], now);
    const arpGain = ctx.createGain();
    arpGain.gain.setValueAtTime(0, now);
    arpGain.channelCount = 1;
    arpGain.channelCountMode = 'explicit';
    arpOsc.connect(arpGain);
    arpGain.connect(musicWarmLp);
    arpOsc.start(now);
    this.arpOsc = arpOsc;
    this.arpGain = arpGain;

    // LAYER 4: Stage-4 Portal Crescendo Celestial Motif (450m -> 600m)
    const leadOsc = ctx.createOscillator();
    leadOsc.setPeriodicWave(leadWave);
    leadOsc.frequency.setValueAtTime(palette.scaleHz[4] * 2, now);
    const leadGain = ctx.createGain();
    leadGain.gain.setValueAtTime(0, now);
    leadGain.channelCount = 1;
    leadGain.channelCountMode = 'explicit';
    leadOsc.connect(leadGain);
    leadGain.connect(musicWarmLp);
    leadOsc.start(now);
    this.leadOsc = leadOsc;
    this.leadGain = leadGain;

    // LAYER 5: Pillowy Muffled Kick + Warm Brushed Clap + Silky Offbeat Shaker
    const kickOsc = ctx.createOscillator();
    kickOsc.type = 'sine';
    kickOsc.frequency.setValueAtTime(48, now);
    const kickGain = ctx.createGain();
    kickGain.gain.setValueAtTime(0, now);
    kickGain.channelCount = 1;
    kickGain.channelCountMode = 'explicit';
    kickOsc.connect(kickGain);
    kickGain.connect(grooveBus);
    kickOsc.start(now);
    this.kickOsc = kickOsc;
    this.kickGain = kickGain;

    const clapBp = ctx.createBiquadFilter();
    clapBp.type = 'bandpass';
    clapBp.frequency.setValueAtTime(1450, now);
    clapBp.Q.setValueAtTime(1.2, now);
    clapBp.channelCount = 1;
    clapBp.channelCountMode = 'explicit';
    setParamRate(clapBp.frequency, 'k-rate');

    const clapGain = ctx.createGain();
    clapGain.gain.setValueAtTime(0, now);
    clapGain.channelCount = 1;
    clapGain.channelCountMode = 'explicit';

    const clapSource = ctx.createBufferSource();
    clapSource.buffer = this.pinkBuffer;
    clapSource.loop = true;
    clapSource.connect(clapBp);
    clapBp.connect(clapGain);
    clapGain.connect(grooveBus);
    clapSource.start(now);
    this.clapSource = clapSource;
    this.clapGain = clapGain;

    const shakerHp = ctx.createBiquadFilter();
    shakerHp.type = 'highpass';
    shakerHp.frequency.setValueAtTime(5000, now);
    shakerHp.Q.setValueAtTime(0.7, now);
    shakerHp.channelCount = 1;
    shakerHp.channelCountMode = 'explicit';
    setParamRate(shakerHp.frequency, 'k-rate');

    const shakerGain = ctx.createGain();
    shakerGain.gain.setValueAtTime(0, now);
    shakerGain.channelCount = 1;
    shakerGain.channelCountMode = 'explicit';

    const shakerSource = ctx.createBufferSource();
    shakerSource.buffer = this.pinkBuffer;
    shakerSource.loop = true;
    shakerSource.connect(shakerHp);
    shakerHp.connect(shakerGain);
    shakerGain.connect(grooveBus);
    shakerSource.start(now);
    this.shakerSource = shakerSource;
    this.shakerGain = shakerGain;

    // Sample-accurate lookahead sequencer (118 BPM D1 / 124 BPM D2)
    this.seqStep = 0;
    this.nextStepTimeS = now + 0.05;
    if (!this.isOffline && typeof setInterval !== 'undefined') {
      this.seqTimer = setInterval(() => {
        if (!this.ctx || !this.effectiveAudio) return;
        const horizon = this.ctx.currentTime + 0.18;
        if (this.nextStepTimeS < this.ctx.currentTime - 0.15) {
          this.nextStepTimeS = this.ctx.currentTime + 0.03;
        }
        while (this.nextStepTimeS < horizon) {
          this.scheduleMusicStep(this.seqStep, this.nextStepTimeS);
          const bpm = getDimensionPalette(this.dimensionId).musicBpm;
          this.nextStepTimeS += 60 / bpm / 4;
          this.seqStep = (this.seqStep + 1) % 64;
        }
      }, 65);
    }
  }

  /**
   * Schedule a single 16th-note step of the D012 Escalating Melodic Pulse (0m -> 600m).
   * Zero per-step node allocation; all voices pre-allocated and softly filtered.
   */
  scheduleMusicStep(step: number, t: number): void {
    if (!this.ctx) return;
    const palette = getDimensionPalette(this.dimensionId);
    const stepDurS = 60 / palette.musicBpm / 4;
    const barIdx = Math.floor(step / 16) % palette.padChordHz.length;
    const stepInBar = step % 16;
    const p = this.progressNorm;

    if (stepInBar === 0) {
      this.padChordIdx = barIdx;
      this.updatePadChord(t);
    }

    const chord = palette.padChordHz[barIdx];

    // 1. Pillowy 4-on-the-floor heartbeat kick (active from 0m, slightly punchier as distance climbs)
    if (this.kickOsc && this.kickGain && stepInBar % 4 === 0) {
      const kickAmp = 0.2 + p * 0.07;
      this.kickOsc.frequency.cancelScheduledValues(t);
      this.kickOsc.frequency.setValueAtTime(104, t);
      this.kickOsc.frequency.exponentialRampToValueAtTime(45, t + 0.095);

      this.kickGain.gain.cancelScheduledValues(t);
      this.kickGain.gain.setValueAtTime(0, t);
      this.kickGain.gain.linearRampToValueAtTime(kickAmp, t + 0.006);
      this.kickGain.gain.linearRampToValueAtTime(kickAmp * 0.24, t + 0.075);
      this.kickGain.gain.linearRampToValueAtTime(0, t + 0.16);
    }

    // 2. Warm Rolling Driving Sub-Bass (offbeat liquid sidechain pulse, intensifies smoothly 0m -> 600m)
    const bassSteps = p >= 0.5
      ? stepInBar === 0 || stepInBar === 2 || stepInBar === 3 || stepInBar === 6 || stepInBar === 8 || stepInBar === 10 || stepInBar === 11 || stepInBar === 14
      : stepInBar === 2 || stepInBar === 6 || stepInBar === 10 || stepInBar === 14;
    if (this.bassOsc && this.bassGain && bassSteps) {
      const rootHz = chord[0] * 0.5;
      const bassHz = stepInBar === 14 ? chord[1] * 0.5 : rootHz;
      const amp = (stepInBar % 4 === 2 ? 0.19 : 0.13) * (0.82 + p * 0.25);
      const len = stepDurS * 1.5;

      this.bassOsc.frequency.cancelScheduledValues(t);
      this.bassOsc.frequency.setValueAtTime(bassHz, t);

      this.bassGain.gain.cancelScheduledValues(t);
      this.bassGain.gain.setValueAtTime(0, t);
      this.bassGain.gain.linearRampToValueAtTime(amp, t + 0.01);
      this.bassGain.gain.linearRampToValueAtTime(amp * 0.45, t + len * 0.55);
      this.bassGain.gain.linearRampToValueAtTime(0, t + len);
    }

    // 3. Stage 2+ (150m -> 600m): Warm brushed clap/snare on beats 2 & 4 + silky offbeat shaker
    if (p >= 0.2 && this.clapGain && (stepInBar === 4 || stepInBar === 12)) {
      const clapIntensity = Math.min(1, (p - 0.18) / 0.22);
      const amp = 0.068 * clapIntensity;
      this.clapGain.gain.cancelScheduledValues(t);
      this.clapGain.gain.setValueAtTime(0, t);
      this.clapGain.gain.linearRampToValueAtTime(amp, t + 0.008);
      this.clapGain.gain.linearRampToValueAtTime(amp * 0.25, t + 0.055);
      this.clapGain.gain.linearRampToValueAtTime(0, t + 0.11);
    }

    if (p >= 0.2 && this.shakerGain && (stepInBar % 4 === 2 || (p >= 0.65 && stepInBar % 2 === 1))) {
      const shakeIntensity = Math.min(1, (p - 0.18) / 0.25);
      const amp = (stepInBar % 4 === 2 ? 0.036 : 0.018) * shakeIntensity;
      this.shakerGain.gain.cancelScheduledValues(t);
      this.shakerGain.gain.setValueAtTime(0, t);
      this.shakerGain.gain.linearRampToValueAtTime(amp, t + 0.005);
      this.shakerGain.gain.linearRampToValueAtTime(0, t + 0.044);
    }

    // 4. Warm Filtered Melodic Pulse Arpeggio (0–150m subtle quarter pulse -> 150–300m 8ths -> 300–600m flowing 16ths!)
    const fireArp =
      p >= 0.5
        ? true // Full flowing filtered 16th-note pulse (300m -> 600m!)
        : p >= 0.22
          ? stepInBar % 2 === 0 // Energetic 8th-note pulse (150m -> 300m)
          : stepInBar % 4 === 0 || stepInBar === 10; // Inviting warm launch pulse (0m -> 150m)
    if (fireArp && this.arpOsc && this.arpGain && this.musicMode !== 'dead') {
      const arpPattern = this.dimensionId === 1 ? D1_PULSE_ARP : D2_PULSE_ARP;
      const noteIdx = arpPattern[stepInBar % arpPattern.length];
      if (noteIdx >= 0) {
        const freq = palette.scaleHz[noteIdx % palette.scaleHz.length];
        const stageGain = 0.055 + p * 0.065;
        const amp = stepInBar % 4 === 0 ? stageGain : stageGain * 0.74;
        const len = stepDurS * (p >= 0.5 ? 1.5 : 2.1);

        this.arpOsc.frequency.cancelScheduledValues(t);
        this.arpOsc.frequency.setValueAtTime(freq, t);

        this.arpGain.gain.cancelScheduledValues(t);
        this.arpGain.gain.setValueAtTime(0, t);
        this.arpGain.gain.linearRampToValueAtTime(amp, t + 0.01);
        this.arpGain.gain.linearRampToValueAtTime(amp * 0.32, t + len * 0.45);
        this.arpGain.gain.linearRampToValueAtTime(0, t + len);
      }
    }

    // 5. Stage 4 (450m -> 600m Portal Crescendo): Soaring celestial harmonic top-line!
    if (p >= 0.72 && this.leadOsc && this.leadGain && this.musicMode === 'playing') {
      const leadPattern = this.dimensionId === 1 ? D1_CRESCENDO_MOTIF : D2_CRESCENDO_MOTIF;
      const leadIdx = leadPattern[step % leadPattern.length];
      if (leadIdx >= 0) {
        const lift = Math.min(1, (p - 0.7) / 0.22);
        const freq = palette.scaleHz[leadIdx % palette.scaleHz.length] * 2;
        const amp = 0.078 * lift;
        const len = Math.min(0.42, stepDurS * 3.0);

        this.leadOsc.frequency.cancelScheduledValues(t);
        this.leadOsc.frequency.setValueAtTime(freq, t);

        this.leadGain.gain.cancelScheduledValues(t);
        this.leadGain.gain.setValueAtTime(0, t);
        this.leadGain.gain.linearRampToValueAtTime(amp, t + 0.014);
        this.leadGain.gain.linearRampToValueAtTime(amp * 0.36, t + len * 0.45);
        this.leadGain.gain.linearRampToValueAtTime(0, t + len);
      }
    }
  }

  /** Pre-schedule the escalating 0m -> 600m soundtrack across [startS, endS) for H4′ testing. */
  scheduleOfflineMusicRange(startS: number, endS: number): void {
    let t = startS;
    let step = 0;
    const span = Math.max(0.1, endS - startS);
    while (t < endS - 0.15) {
      const p = Math.max(0, Math.min(1, (t - startS) / span));
      this.setProgress(p, t);
      this.scheduleMusicStep(step, t);
      const bpm = getDimensionPalette(this.dimensionId).musicBpm;
      t += 60 / bpm / 4;
      step = (step + 1) % 64;
    }
  }

  private updatePadChord(atTime?: number): void {
    if (!this.ctx || this.padOscs.length === 0) return;
    const t = atTime ?? this.ctx.currentTime;
    const palette = getDimensionPalette(this.dimensionId);
    const chord = palette.padChordHz[this.padChordIdx % palette.padChordHz.length];
    if (t <= 0.001) {
      for (let idx = 0; idx < this.padOscs.length; idx++) {
        this.padOscs[idx].frequency.setValueAtTime((chord[idx] ?? chord[0]) * 0.5, t);
      }
      return;
    }
    for (let idx = 0; idx < this.padOscs.length; idx++) {
      this.padOscs[idx].frequency.setTargetAtTime((chord[idx] ?? chord[0]) * 0.5, t, 0.28);
    }
  }

  /** Modulate tactile calligraphic silk shimmer while drawing (0 = silent, 1 = fast stroke). */
  setStrokeVelocity(speedNorm: number, atTime?: number): void {
    if (!this.ctx || !this.shimmerGain || !this.shimmerFilter) return;
    if (!this.isOffline && !this.effectiveAudio) return;
    const t = atTime ?? this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, speedNorm));
    const targetGain = clamped > 0.02 ? 0.024 + Math.pow(clamped, 0.85) * 0.115 : 0;
    const targetFreq = 650 + clamped * 1000;
    this.shimmerGain.gain.setTargetAtTime(targetGain, t, 0.022);
    this.shimmerFilter.frequency.setTargetAtTime(targetFreq, t, 0.026);
  }

  /** Warm marimba/kalimba ribbon pluck (C3.2 + Headphone Stereo + Liquid Pitch-Bend). */
  triggerPluck(normalSpeed: number, atTime?: number, panNorm?: number): boolean {
    if (!this.ctx || this.pluckPool.length === 0) return false;
    if (!this.isOffline && !this.effectiveAudio) return false;
    if (normalSpeed <= TUNING.AUDIO_PLUCK_SPEED_THRESHOLD) return false;

    const t = atTime ?? this.ctx.currentTime;
    if ((t - this.lastPluckTimeS) * 1000 < TUNING.AUDIO_PLUCK_COOLDOWN_MS) {
      return false;
    }

    if ((t - this.lastContactTimeS) * 1000 > TUNING.AUDIO_PLUCK_SCALE_RESET_MS) {
      this.scaleStep = 0;
      this.surfApexStep = 0;
    } else if (this.scaleStep < 7) {
      this.scaleStep++;
    } else {
      this.surfApexStep = (this.surfApexStep + 1) % 4;
    }
    this.lastPluckTimeS = t;
    this.lastContactTimeS = t;

    const desiredZone: -1 | 0 | 1 =
      panNorm !== undefined && Number.isFinite(panNorm)
        ? panNorm < -0.22
          ? -1
          : panNorm > 0.22
            ? 1
            : 0
        : this.scaleStep % 2 === 0
          ? -1
          : 1;

    let voice = this.pluckPool[0];
    let bestFree = Infinity;
    for (const candidate of this.pluckPool) {
      if (candidate.zone === desiredZone && candidate.freeAt < bestFree) {
        bestFree = candidate.freeAt;
        voice = candidate;
      }
    }
    if (voice.freeAt > t) {
      for (const candidate of this.pluckPool) {
        if (candidate.freeAt < voice.freeAt) {
          voice = candidate;
        }
      }
    }

    const palette = getDimensionPalette(this.dimensionId);
    const apexPattern = [7, 5, 6, 7];
    const noteIndex = this.scaleStep < 7 ? this.scaleStep : apexPattern[this.surfApexStep];
    const freq = palette.scaleHz[noteIndex % palette.scaleHz.length];

    const velNorm = Math.min(1, normalSpeed / 700);
    const amp = Math.min(0.28, 0.11 + velNorm * 0.16);
    const dur = 0.25 + velNorm * 0.04;

    const startT = voice.freeAt > t ? t + 0.006 : t;
    if (voice.freeAt > t) {
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setTargetAtTime(0, t, 0.0012);
    }

    voice.osc.frequency.cancelScheduledValues(startT);
    voice.osc.frequency.setValueAtTime(freq * 1.045, startT);
    voice.osc.frequency.linearRampToValueAtTime(freq, startT + 0.032);

    voice.gain.gain.cancelScheduledValues(startT);
    voice.gain.gain.setValueAtTime(0, startT);
    voice.gain.gain.linearRampToValueAtTime(amp, startT + 0.007);
    voice.gain.gain.linearRampToValueAtTime(amp * 0.28, startT + 0.075);
    voice.gain.gain.linearRampToValueAtTime(0, startT + dur + 0.015);

    voice.freeAt = startT + dur + 0.02;
    return true;
  }

  /** Sparkling ascending harmonic fifth + octave chime for Resonance Shard pickup (pooled, zero-GC). */
  triggerShard(atTime?: number): void {
    if (!this.ctx || !this.shardVoice) return;
    if (!this.isOffline && !this.effectiveAudio) return;
    const t = atTime ?? this.ctx.currentTime;
    const palette = getDimensionPalette(this.dimensionId);
    const root = palette.scaleHz[4] * 1.5;
    const fifth = root * 1.498;
    const voice = this.shardVoice;

    const sA = voice.freeAt > t ? t + 0.006 : t;
    if (voice.freeAt > t) {
      voice.gainA.gain.cancelScheduledValues(t);
      voice.gainA.gain.setTargetAtTime(0, t, 0.0012);
      voice.gainB.gain.cancelScheduledValues(t);
      voice.gainB.gain.setTargetAtTime(0, t, 0.0012);
    }

    voice.oscA.frequency.setValueAtTime(root, sA);
    voice.gainA.gain.cancelScheduledValues(sA);
    voice.gainA.gain.setValueAtTime(0, sA);
    voice.gainA.gain.linearRampToValueAtTime(0.15, sA + 0.006);
    voice.gainA.gain.linearRampToValueAtTime(0.04, sA + 0.095);
    voice.gainA.gain.linearRampToValueAtTime(0, sA + 0.32);

    const sB = sA + 0.042;
    voice.oscB.frequency.setValueAtTime(fifth, sB);
    voice.gainB.gain.cancelScheduledValues(sB);
    voice.gainB.gain.setValueAtTime(0, sB);
    voice.gainB.gain.linearRampToValueAtTime(0.145, sB + 0.006);
    voice.gainB.gain.linearRampToValueAtTime(0.038, sB + 0.095);
    voice.gainB.gain.linearRampToValueAtTime(0, sB + 0.32);

    voice.freeAt = sB + 0.34;
  }

  /**
   * Supersonic micro-reward milestone chime at 25% / 50% / 75% progress (pooled, zero-GC).
   * Rises cleanly in pitch across tiers (tier 1 -> tier 2 -> tier 3) to build finish-line excitement.
   */
  triggerMilestone(tier: 1 | 2 | 3, atTime?: number): void {
    if (!this.ctx || !this.shardVoice) return;
    if (!this.isOffline && !this.effectiveAudio) return;
    const t = atTime ?? this.ctx.currentTime;
    const palette = getDimensionPalette(this.dimensionId);
    const baseIdx = tier === 1 ? 2 : tier === 2 ? 4 : 6;
    const root = palette.scaleHz[baseIdx] * 1.5;
    const top = palette.scaleHz[Math.min(7, baseIdx + 1)] * 2.0;
    const voice = this.shardVoice;

    const sA = voice.freeAt > t ? t + 0.006 : t;
    if (voice.freeAt > t) {
      voice.gainA.gain.cancelScheduledValues(t);
      voice.gainA.gain.setTargetAtTime(0, t, 0.0012);
      voice.gainB.gain.cancelScheduledValues(t);
      voice.gainB.gain.setTargetAtTime(0, t, 0.0012);
    }

    voice.oscA.frequency.setValueAtTime(root, sA);
    voice.gainA.gain.cancelScheduledValues(sA);
    voice.gainA.gain.setValueAtTime(0, sA);
    voice.gainA.gain.linearRampToValueAtTime(0.135, sA + 0.008);
    voice.gainA.gain.linearRampToValueAtTime(0.045, sA + 0.14);
    voice.gainA.gain.linearRampToValueAtTime(0, sA + 0.38);

    const sB = sA + 0.065;
    voice.oscB.frequency.setValueAtTime(top, sB);
    voice.gainB.gain.cancelScheduledValues(sB);
    voice.gainB.gain.setValueAtTime(0, sB);
    voice.gainB.gain.linearRampToValueAtTime(0.15, sB + 0.008);
    voice.gainB.gain.linearRampToValueAtTime(0.05, sB + 0.16);
    voice.gainB.gain.linearRampToValueAtTime(0, sB + 0.44);

    voice.freeAt = sB + 0.45;
  }

  /** Smoothly duck the crash ping-pong echo tail to 0 over 80 ms on instant retry. */
  duckCrashEcho(atTime?: number): void {
    if (!this.ctx || !this.crashEchoDuckGain) return;
    const t = atTime ?? this.ctx.currentTime;
    const gain = this.crashEchoDuckGain.gain;
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(0, t, 0.022);
    gain.linearRampToValueAtTime(0, t + 0.08);
  }

  /** Visceral, phone-audible cushioned dimensional crash + ~1.0s stereo ping-pong echo (C3.3). */
  triggerCrash(atTime?: number): void {
    if (!this.ctx || !this.sfxBus) return;
    if (!this.isOffline && !this.effectiveAudio) return;
    const t = atTime ?? this.ctx.currentTime;

    if (this.crashVoice && this.crashVoice.stopAt > t) {
      this.stealVoiceSmoothly(this.crashVoice, t);
    }

    if (this.crashEchoDuckGain) {
      this.crashEchoDuckGain.gain.cancelScheduledValues(t);
      this.crashEchoDuckGain.gain.setTargetAtTime(0.52, t, 0.008);
    }

    const masterCrash = this.ctx.createGain();
    masterCrash.gain.setValueAtTime(1, t);
    masterCrash.connect(this.sfxBus);
    const nodes: AudioScheduledSourceNode[] = [];

    const bodyOsc = this.ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(92, t);
    bodyOsc.frequency.exponentialRampToValueAtTime(36, t + 0.22);
    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0, t);
    bodyGain.gain.linearRampToValueAtTime(0.46, t + 0.007);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    bodyGain.gain.linearRampToValueAtTime(0, t + 0.32);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(masterCrash);
    bodyOsc.start(t);
    bodyOsc.stop(t + 0.34);
    nodes.push(bodyOsc);

    const harmOsc = this.ctx.createOscillator();
    harmOsc.type = 'triangle';
    harmOsc.frequency.setValueAtTime(114, t);
    harmOsc.frequency.exponentialRampToValueAtTime(64, t + 0.2);
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.harmonicShaperCurve;
    shaper.oversample = '2x';
    const harmBand = this.ctx.createBiquadFilter();
    harmBand.type = 'bandpass';
    harmBand.frequency.setValueAtTime(245, t);
    harmBand.frequency.exponentialRampToValueAtTime(195, t + 0.19);
    harmBand.Q.setValueAtTime(1.05, t);
    setParamRate(harmBand.frequency, 'k-rate');
    const harmGain = this.ctx.createGain();
    harmGain.gain.setValueAtTime(0, t);
    harmGain.gain.linearRampToValueAtTime(0.39, t + 0.007);
    harmGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    harmGain.gain.linearRampToValueAtTime(0, t + 0.24);
    harmOsc.connect(shaper);
    shaper.connect(harmBand);
    harmBand.connect(harmGain);
    harmGain.connect(masterCrash);
    harmOsc.start(t);
    harmOsc.stop(t + 0.26);
    nodes.push(harmOsc);

    if (this.pinkBuffer) {
      const burst = this.ctx.createBufferSource();
      burst.buffer = this.pinkBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900, t);
      bp.Q.setValueAtTime(1.6, t);
      const bGain = this.ctx.createGain();
      bGain.gain.setValueAtTime(0, t);
      bGain.gain.linearRampToValueAtTime(0.26, t + 0.004);
      bGain.gain.linearRampToValueAtTime(0, t + 0.019);
      burst.connect(bp);
      bp.connect(bGain);
      bGain.connect(masterCrash);
      burst.start(t);
      burst.stop(t + 0.025);
      nodes.push(burst);
    }

    const crystalBus = this.ctx.createGain();
    crystalBus.gain.setValueAtTime(1, t);

    const crystalDry = this.ctx.createGain();
    crystalDry.gain.setValueAtTime(0.58, t);
    crystalBus.connect(crystalDry);
    crystalDry.connect(masterCrash);

    let crystalEchoSend: GainNode | undefined;
    if (this.crashEchoIn) {
      crystalEchoSend = this.ctx.createGain();
      crystalEchoSend.gain.setValueAtTime(0.86, t);
      crystalBus.connect(crystalEchoSend);
      crystalEchoSend.connect(this.crashEchoIn);
    }

    const palette = getDimensionPalette(this.dimensionId);
    const bellPartials = [
      { freq: palette.scaleHz[7] * 2, delay: 0.008, detune: -4, decay: 0.52, peak: 0.072 },
      { freq: palette.scaleHz[7] * 3.09, delay: 0.014, detune: 5, decay: 0.46, peak: 0.056 },
      { freq: palette.scaleHz[7] * 4.02, delay: 0.022, detune: -3, decay: 0.42, peak: 0.044 },
    ];

    let longestOsc: OscillatorNode | null = null;
    let maxStopAt = t + 0.4;

    for (const part of bellPartials) {
      const st = t + part.delay;
      const stopAt = st + part.decay + 0.04;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(part.freq, st);
      osc.detune.setValueAtTime(part.detune, st);

      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0, st);
      pg.gain.linearRampToValueAtTime(part.peak, st + 0.012);
      pg.gain.exponentialRampToValueAtTime(0.0006, st + part.decay);
      pg.gain.linearRampToValueAtTime(0, st + part.decay + 0.024);

      osc.connect(pg);
      pg.connect(crystalBus);
      osc.start(st);
      osc.stop(stopAt);
      nodes.push(osc);
      if (stopAt >= maxStopAt) {
        maxStopAt = stopAt;
        longestOsc = osc;
      }
    }

    const scatterSpec = [
      { freq: palette.scaleHz[7] * 2, delay: 0.018, peak: 0.085 },
      { freq: palette.scaleHz[5] * 2, delay: 0.068, peak: 0.074 },
      { freq: palette.scaleHz[2] * 2, delay: 0.132, peak: 0.064 },
    ];

    for (const item of scatterSpec) {
      const st = t + item.delay;
      const stopAt = st + 0.23;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(item.freq, st);
      osc.frequency.exponentialRampToValueAtTime(item.freq * 0.96, st + 0.18);

      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0, st);
      sg.gain.linearRampToValueAtTime(item.peak, st + 0.006);
      sg.gain.exponentialRampToValueAtTime(0.0008, st + 0.2);
      sg.gain.linearRampToValueAtTime(0, st + 0.22);

      osc.connect(sg);
      sg.connect(crystalBus);
      osc.start(st);
      osc.stop(stopAt);
      nodes.push(osc);
      if (stopAt >= maxStopAt) {
        maxStopAt = stopAt;
        longestOsc = osc;
      }
    }

    this.bindOneShotCleanup(longestOsc, masterCrash, crystalEchoSend);
    this.crashVoice = {
      startedAt: t,
      stopAt: maxStopAt,
      gain: masterCrash,
      auxGain: crystalEchoSend,
      nodes,
    };
  }

  /** Bright, joyful 3-note ascending Lydian shimmer chime on New Record achievement. */
  triggerNewRecord(atTime?: number): void {
    if (!this.ctx || !this.sfxBus) return;
    if (!this.isOffline && !this.effectiveAudio) return;
    const t = atTime ?? this.ctx.currentTime;

    if (this.newRecordVoice && this.newRecordVoice.stopAt > t) {
      this.stealVoiceSmoothly(this.newRecordVoice, t);
    }

    const masterCelebrate = this.ctx.createGain();
    masterCelebrate.gain.setValueAtTime(1, t);
    masterCelebrate.connect(this.sfxBus);
    const nodes: AudioScheduledSourceNode[] = [];
    const palette = getDimensionPalette(this.dimensionId);

    const notes = [
      { freq: palette.scaleHz[2] * 2, delay: 0, decay: 0.34, amp: 0.13 },
      { freq: palette.scaleHz[3] * 2, delay: 0.068, decay: 0.36, amp: 0.135 },
      { freq: palette.scaleHz[6] * 2, delay: 0.14, decay: 0.44, amp: 0.15 },
    ];

    let lastOsc: OscillatorNode | null = null;
    for (const n of notes) {
      const st = t + n.delay;
      const core = this.ctx.createOscillator();
      core.type = 'sine';
      core.frequency.setValueAtTime(n.freq, st);
      const coreGain = this.ctx.createGain();
      coreGain.gain.setValueAtTime(0, st);
      coreGain.gain.linearRampToValueAtTime(n.amp, st + 0.008);
      coreGain.gain.exponentialRampToValueAtTime(0.0008, st + n.decay);
      coreGain.gain.linearRampToValueAtTime(0, st + n.decay + 0.02);
      core.connect(coreGain);
      coreGain.connect(masterCelebrate);
      core.start(st);
      core.stop(st + n.decay + 0.03);
      nodes.push(core);
      lastOsc = core;
    }

    this.bindOneShotCleanup(lastOsc, masterCelebrate);
    this.newRecordVoice = { startedAt: t, stopAt: t + 0.62, gain: masterCelebrate, nodes };
  }

  /** Lush ascending harmonic bloom with sweeping shimmer on Dimensional Portal entry. */
  triggerPortal(atTime?: number): void {
    if (!this.ctx || !this.sfxBus) return;
    if (!this.isOffline && !this.effectiveAudio) return;
    const t = atTime ?? this.ctx.currentTime;

    if (this.portalVoice && this.portalVoice.stopAt > t) {
      this.stealVoiceSmoothly(this.portalVoice, t);
    }

    const masterPortal = this.ctx.createGain();
    masterPortal.gain.setValueAtTime(1, t);
    masterPortal.connect(this.sfxBus);
    const nodes: AudioScheduledSourceNode[] = [];
    const palette = getDimensionPalette(this.dimensionId);

    const warpRatio = 1.12246;
    const chord = [
      { freq: palette.scaleHz[0] * 0.5, type: 'sine' as OscillatorType, amp: 0.14 },
      { freq: palette.scaleHz[0], type: 'triangle' as OscillatorType, amp: 0.1 },
      { freq: palette.scaleHz[2], type: 'sine' as OscillatorType, amp: 0.1 },
      { freq: palette.scaleHz[3], type: 'triangle' as OscillatorType, amp: 0.095 },
      { freq: palette.scaleHz[7], type: 'sine' as OscillatorType, amp: 0.1 },
    ];

    let lastOsc: OscillatorNode | null = null;
    for (let idx = 0; idx < chord.length; idx++) {
      const voice = chord[idx];
      const st = t + idx * 0.048;
      const osc = this.ctx.createOscillator();
      osc.type = voice.type;
      osc.frequency.setValueAtTime(voice.freq, st);
      osc.frequency.exponentialRampToValueAtTime(voice.freq * warpRatio, st + 0.52);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(voice.amp, st + 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.64);
      g.gain.linearRampToValueAtTime(0, st + 0.68);

      osc.connect(g);
      g.connect(masterPortal);
      osc.start(st);
      osc.stop(st + 0.7);
      nodes.push(osc);
      lastOsc = osc;
    }

    if (this.pinkBuffer) {
      const wash = this.ctx.createBufferSource();
      wash.buffer = this.pinkBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(480, t);
      filter.frequency.exponentialRampToValueAtTime(2600, t + 0.64);
      filter.Q.setValueAtTime(2.6, t);
      setParamRate(filter.frequency, 'k-rate');

      const wg = this.ctx.createGain();
      wg.gain.setValueAtTime(0, t);
      wg.gain.linearRampToValueAtTime(0.14, t + 0.26);
      wg.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      wg.gain.linearRampToValueAtTime(0, t + 0.76);

      wash.connect(filter);
      filter.connect(wg);
      wg.connect(masterPortal);
      wash.start(t);
      wash.stop(t + 0.78);
      nodes.push(wash);
    }

    this.bindOneShotCleanup(lastOsc, masterPortal);
    this.portalVoice = { startedAt: t, stopAt: t + 0.96, gain: masterPortal, nodes };
  }

  private bindOneShotCleanup(
    lastSource: AudioScheduledSourceNode | null,
    bus: GainNode,
    auxBus?: GainNode,
  ): void {
    if (this.isOffline || !lastSource) return;
    lastSource.onended = () => {
      try {
        bus.disconnect();
        auxBus?.disconnect();
      } catch {
        // Already disconnected
      }
    };
  }

  private stealVoiceSmoothly(voice: ActiveVoice, t: number): void {
    try {
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setTargetAtTime(0, t, 0.003);
      voice.gain.gain.linearRampToValueAtTime(0, t + 0.012);
      if (voice.auxGain) {
        voice.auxGain.gain.cancelScheduledValues(t);
        voice.auxGain.gain.setTargetAtTime(0, t, 0.003);
        voice.auxGain.gain.linearRampToValueAtTime(0, t + 0.012);
      }
      for (const n of voice.nodes) {
        try {
          n.stop(t + 0.016);
        } catch {
          // Already stopped
        }
      }
      voice.stopAt = t + 0.016;
    } catch {
      // Safe guard
    }
  }

  private stopSafely(node: AudioScheduledSourceNode | null): void {
    if (!node) return;
    try {
      node.stop();
    } catch {
      // Already stopped or unstarted
    }
  }

  dispose(): void {
    if (this.seqTimer !== null) {
      clearInterval(this.seqTimer);
      this.seqTimer = null;
    }
    this.stopSafely(this.shimmerSource);
    this.stopSafely(this.clapSource);
    this.stopSafely(this.shakerSource);
    this.stopSafely(this.bassOsc);
    this.stopSafely(this.arpOsc);
    this.stopSafely(this.leadOsc);
    this.stopSafely(this.kickOsc);
    for (const o of this.padOscs) this.stopSafely(o);
    for (const v of this.pluckPool) {
      this.stopSafely(v.osc);
    }
    if (this.shardVoice) {
      this.stopSafely(this.shardVoice.oscA);
      this.stopSafely(this.shardVoice.oscB);
      this.shardVoice = null;
    }
    for (const active of [this.crashVoice, this.portalVoice, this.newRecordVoice]) {
      if (active) {
        for (const n of active.nodes) this.stopSafely(n);
      }
    }
    for (const node of [...this.crashEchoNodes, ...this.musicSpaceNodes]) {
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    }
    this.crashEchoIn = null;
    this.crashEchoDuckGain = null;
    this.crashEchoNodes = [];
    this.musicSpaceNodes = [];
    this.padOscs = [];
    this.pluckPool = [];
    if (this.ctx && !this.isOffline) {
      void (this.ctx as AudioContext).close().catch(() => {});
    }
    this.ctx = null;
  }
}

/**
 * H4′ Worst-Case 60-Second Storm Harness Helper (runs inside Chromium OfflineAudioContext).
 * Schedules the FULL 118-124 BPM escalating melodic pulse (0m -> 600m across D1 & D2) +
 * milestone chimes + velvet drawing shimmer + 40 contacts/sec + 3 crashes (with 80ms echo duck) + shards + portal.
 */
export async function runOfflineAudioStormTest(
  durationS = 60,
  sampleRate = 44100,
): Promise<{
  durationS: number;
  sampleRate: number;
  peakLinear: number;
  peakDbfs: number;
  maxDeltaSample: number;
  renderMs: number;
  realtimeRatio: number;
  plucksAttempted: number;
  plucksTriggered: number;
  passed: boolean;
}> {
  const frameCount = Math.floor(durationS * sampleRate);
  const offlineCtx = new OfflineAudioContext(2, frameCount, sampleRate);
  const engine = new CushionAudioEngine(true, offlineCtx);
  engine.setDimension(1, 0);
  engine.setMusicMode('playing', 0);

  engine.scheduleOfflineMusicRange(0.05, Math.min(24.0, durationS));
  if (durationS > 24.0) {
    engine.setDimension(2, 24.0);
    engine.scheduleOfflineMusicRange(24.05, durationS);
    engine.setDimension(1, 0);
  }

  let plucksAttempted = 0;
  let plucksTriggered = 0;

  for (let i = 0; i < durationS * 40; i++) {
    const t = 0.05 + i * 0.025;
    if (t >= durationS - 0.5) break;
    if (t >= 24.0 && i > 0 && 0.05 + (i - 1) * 0.025 < 24.0) {
      engine.setDimension(2, 24.0);
    }
    plucksAttempted++;
    const speed = 90 + ((i * 73) % 750);
    const panNorm = Math.sin(i * 0.17);
    if (engine.triggerPluck(speed, t, panNorm)) {
      plucksTriggered++;
    }
    if (i % 4 === 0) {
      engine.setStrokeVelocity(((i % 20) / 20) * 0.95, t);
    }
    if (i % 60 === 10) {
      engine.triggerShard(t);
    }
  }

  engine.triggerMilestone(1, 6.0);
  engine.triggerCrash(12.0);
  engine.duckCrashEcho(12.35);
  engine.triggerMilestone(2, 18.0);
  engine.triggerCrash(30.0);
  engine.triggerMilestone(3, 36.0);
  engine.triggerNewRecord(40.0);
  engine.triggerCrash(48.0);
  engine.triggerPortal(56.0);

  const startMs = performance.now();
  const rendered = await offlineCtx.startRendering();
  const renderMs = performance.now() - startMs;

  let peakLinear = 0;
  let maxDeltaSample = 0;
  for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
    const samples = rendered.getChannelData(ch);
    let prev = samples[0] ?? 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const abs = Math.abs(s);
      if (abs > peakLinear) peakLinear = abs;
      if (i > 0) {
        const delta = Math.abs(s - prev);
        if (delta > maxDeltaSample) maxDeltaSample = delta;
      }
      prev = s;
    }
  }

  const peakDbfs = peakLinear > 1e-12 ? 20 * Math.log10(peakLinear) : -Infinity;
  const realtimeRatio = renderMs / (durationS * 1000);
  const passed = peakDbfs <= -1.0 && maxDeltaSample < 0.25 && realtimeRatio < 0.5;

  return {
    durationS,
    sampleRate,
    peakLinear,
    peakDbfs,
    maxDeltaSample,
    renderMs,
    realtimeRatio,
    plucksAttempted,
    plucksTriggered,
    passed,
  };
}
