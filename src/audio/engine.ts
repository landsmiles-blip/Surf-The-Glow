import {
  getDimensionAudioSpec,
  TUNING,
  type DimensionAudioSpec,
  type DimensionId,
} from '../tuning.ts';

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
    // Even-order asymmetry + tanh saturation for warm phone-audible crash punch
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

/**
 * D019 Hybrid Audio Engine:
 * - Warm evolving original `.mp3` music stems (`stem_ocean`, `stem_twilight`, `stem_aurora`)
 *   streamed via a single lightweight looping `AudioBufferSourceNode` (~800 Hz warmth, 0% Content ID risk, < 0.15x RT).
 * - Crisp, low-latency procedural Web Audio SFX (pooled marimba plucks, velvet drawing shimmer,
 *   shard chimes, milestone chimes, portal bloom, and ~1.0s stereo crash echo with 80ms duck).
 */
export class CushionAudioEngine {
  private ctx: BaseAudioContext | null = null;
  private isOffline = false;
  private musicBus: GainNode | null = null;
  private musicWarmLp: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private sfxLeftBus: GainNode | null = null;
  private sfxRightBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private harmonicShaperCurve = makeHarmonicDriveCurve(3.4);

  // Offline-rendered stereo music stem cache + single active looping node (D019)
  private stemBuffers = new Map<string, AudioBuffer>();
  private stemLoading = new Set<string>();
  private activeStemUrl: string | null = null;
  private activeStemSource: AudioBufferSourceNode | null = null;
  private activeStemGain: GainNode | null = null;

  private pinkBuffer: AudioBuffer | null = null;
  private pinkNoiseSource: AudioBufferSourceNode | null = null;
  private shimmerGain: GainNode | null = null;
  private shimmerFilter: BiquadFilterNode | null = null;

  private musicMode: MusicMode = 'ready';
  private progressNorm = 0;

  // Pre-allocated zero-GC SFX voice pools (C3.2)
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
  private dimensionId: DimensionId = 1;
  private isBonusRift = false;

  private getAudioSpec(): DimensionAudioSpec {
    return getDimensionAudioSpec(this.dimensionId, this.isBonusRift);
  }

  private getStemUrl(id: DimensionId, isBonusRift: boolean): string {
    if (isBonusRift || id === 1) return './audio/stem_ocean.mp3';
    if (id === 2 || id === 3) return './audio/stem_twilight.mp3';
    return './audio/stem_aurora.mp3';
  }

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

  setDimension(id: DimensionId, _atTime?: number, isBonusRift = false): void {
    const changed = this.dimensionId !== id || this.isBonusRift !== isBonusRift;
    this.dimensionId = id;
    this.isBonusRift = isBonusRift;
    this.scaleStep = 0;
    this.surfApexStep = 0;
    if (!this.isOffline && this.ctx && (changed || !this.activeStemSource)) {
      void this.ensureStemPlaying(this.getStemUrl(id, isBonusRift));
    }
  }

  setProgress(progress01: number, atTime?: number): void {
    const clamped = Math.max(0, Math.min(1, progress01));
    this.progressNorm = clamped;
    if (!this.ctx || !this.musicWarmLp) return;
    const t = atTime ?? this.ctx.currentTime;
    // Gently open stem filter across run progress while preserving warmth
    const cutoffHz = 1450 + clamped * 2350;
    this.musicWarmLp.frequency.setTargetAtTime(cutoffHz, t, 0.25);
  }

  setMusicMode(mode: MusicMode, atTime?: number): void {
    this.musicMode = mode;
    if (!this.ctx || !this.musicBus) return;
    const t = atTime ?? this.ctx.currentTime;
    const target = mode === 'playing' ? 0.95 : mode === 'ready' ? 0.45 : 0.22;
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setTargetAtTime(target, t, mode === 'dead' ? 0.045 : 0.16);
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
      void this.ensureStemPlaying(this.getStemUrl(this.dimensionId, this.isBonusRift));
    }
    this.syncPlaybackState();
  }

  /** Start a pre-decoded AudioBuffer stem (also used cleanly by H4′ offline test). */
  startOfflineStemBuffer(buf: AudioBuffer, atTime = 0): void {
    if (!this.ctx || !this.musicWarmLp) return;
    this.stopActiveStem(atTime);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(1.0, atTime);
    gain.connect(this.musicWarmLp);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = Math.min(0.08, buf.duration * 0.1);
    src.loopEnd = Math.max(src.loopStart + 1, buf.duration - 0.08);
    src.connect(gain);
    src.start(atTime, src.loopStart);

    this.activeStemSource = src;
    this.activeStemGain = gain;
  }

  private stopActiveStem(atTime: number): void {
    const oldSrc = this.activeStemSource;
    const oldGain = this.activeStemGain;
    this.activeStemSource = null;
    this.activeStemGain = null;
    if (oldGain && this.ctx) {
      oldGain.gain.cancelScheduledValues(atTime);
      oldGain.gain.setTargetAtTime(0, atTime, 0.09);
      if (oldSrc) {
        try {
          oldSrc.stop(atTime + 0.36);
        } catch {
          // Already stopped
        }
      }
    } else if (oldSrc) {
      this.stopSafely(oldSrc);
    }
  }

  private async ensureStemPlaying(url: string): Promise<void> {
    if (!this.ctx || !this.musicWarmLp || this.isOffline) return;
    if (this.activeStemUrl === url && this.activeStemSource) return;

    const cached = this.stemBuffers.get(url);
    if (cached) {
      this.startCachedStem(url, cached);
      return;
    }
    if (this.stemLoading.has(url) || typeof fetch === 'undefined') return;

    this.stemLoading.add(url);
    try {
      const resp = await fetch(url);
      if (!resp.ok) return;
      const arr = await resp.arrayBuffer();
      if (!this.ctx) return;
      const decoded = await this.ctx.decodeAudioData(arr);
      this.stemBuffers.set(url, decoded);
      const currentTargetUrl = this.getStemUrl(this.dimensionId, this.isBonusRift);
      if (currentTargetUrl === url && this.ctx && this.musicWarmLp) {
        this.startCachedStem(url, decoded);
      }
    } catch {
      // Graceful silence fallback if offline stem fetch/decode is unavailable
    } finally {
      this.stemLoading.delete(url);
    }
  }

  private startCachedStem(url: string, buf: AudioBuffer): void {
    if (!this.ctx || !this.musicWarmLp) return;
    if (this.activeStemUrl === url && this.activeStemSource) return;
    const now = this.ctx.currentTime;
    this.stopActiveStem(now);

    const stemGain = this.ctx.createGain();
    stemGain.gain.setValueAtTime(0.0001, now);
    stemGain.gain.linearRampToValueAtTime(1.0, now + 0.35);
    stemGain.connect(this.musicWarmLp);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const loopStart = Math.min(0.08, buf.duration * 0.1);
    src.loopStart = loopStart;
    src.loopEnd = Math.max(loopStart + 1, buf.duration - 0.08);
    src.connect(stemGain);
    src.start(now, loopStart);

    this.activeStemUrl = url;
    this.activeStemSource = src;
    this.activeStemGain = stemGain;
  }

  private syncPlaybackState(): void {
    if (!this.ctx || this.isOffline) return;
    const liveCtx = this.ctx as AudioContext;
    if (this.effectiveAudio) {
      if (liveCtx.state === 'suspended') {
        void liveCtx.resume().catch(() => {});
      }
      if (!this.activeStemSource) {
        void this.ensureStemPlaying(this.getStemUrl(this.dimensionId, this.isBonusRift));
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
    musicBus.gain.setValueAtTime(this.isOffline ? 0.95 : 0.45, now);
    setParamRate(musicBus.gain, 'k-rate');

    const musicWarmLp = ctx.createBiquadFilter();
    musicWarmLp.type = 'lowpass';
    musicWarmLp.frequency.setValueAtTime(1450, now);
    musicWarmLp.Q.setValueAtTime(0.65, now);
    setParamRate(musicWarmLp.frequency, 'k-rate');
    setParamRate(musicWarmLp.Q, 'k-rate');
    musicWarmLp.connect(musicBus);

    const sfxBus = ctx.createGain();
    sfxBus.gain.setValueAtTime(0.86, now);
    setParamRate(sfxBus.gain, 'k-rate');

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(
      this.effectiveAudio ? TUNING.AUDIO_MASTER_GAIN : 0,
      now,
    );
    setParamRate(masterGain.gain, 'k-rate');

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(TUNING.AUDIO_COMP_THRESHOLD_DB, now);
    compressor.knee.setValueAtTime(TUNING.AUDIO_COMP_KNEE_DB, now);
    compressor.ratio.setValueAtTime(TUNING.AUDIO_COMP_RATIO, now);
    compressor.attack.setValueAtTime(TUNING.AUDIO_COMP_ATTACK_S, now);
    compressor.release.setValueAtTime(TUNING.AUDIO_COMP_RELEASE_S, now);

    // Hard master ceiling (0.86 ~ -1.31 dBFS) guarantees <= -1.0 dBFS with 4x oversampling
    const softClipper = ctx.createWaveShaper();
    softClipper.curve = makeSoftClipCurve(Math.min(0.86, TUNING.AUDIO_CLIP_CEILING));
    softClipper.oversample = '4x';

    musicBus.connect(masterGain);
    sfxBus.connect(masterGain);
    masterGain.connect(compressor);
    compressor.connect(softClipper);
    softClipper.connect(ctx.destination);

    this.musicBus = musicBus;
    this.musicWarmLp = musicWarmLp;
    this.sfxBus = sfxBus;
    this.masterGain = masterGain;

    // Shared stereo matrix merger for sfxBus (mono-safe sum = 1.0)
    const sfxMerger = ctx.createChannelMerger(2);
    sfxMerger.connect(sfxBus);
    this.sfxLeftBus = createStereoFeed(ctx, sfxMerger, 0.68, 0.32, now);
    this.sfxRightBus = createStereoFeed(ctx, sfxMerger, 0.32, 0.68, now);

    const pluckWave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0]),
      new Float32Array([0, 1.0, 0.28, 0.06]),
    );
    const shardWave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0]),
      new Float32Array([0, 1.0, 0.4, 0.14]),
    );

    // Pre-generate 2s crossfaded pink-noise buffer once (C3.4) with 1 shared looping source for tactile brush shimmer
    this.pinkBuffer = createPinkNoiseBuffer(ctx, TUNING.AUDIO_PINK_NOISE_DURATION_S);
    const pinkNoiseSource = ctx.createBufferSource();
    pinkNoiseSource.buffer = this.pinkBuffer;
    pinkNoiseSource.loop = true;
    pinkNoiseSource.start(now);
    this.pinkNoiseSource = pinkNoiseSource;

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
    setParamRate(shimmerGain.gain, 'k-rate');

    pinkNoiseSource.connect(shimmerFilter);
    shimmerFilter.connect(shimmerGain);
    shimmerGain.connect(sfxBus);

    this.shimmerFilter = shimmerFilter;
    this.shimmerGain = shimmerGain;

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
      setParamRate(osc.frequency, 'k-rate');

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
    setParamRate(oscA.frequency, 'k-rate');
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
    setParamRate(oscB.frequency, 'k-rate');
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

    const spec = this.getAudioSpec();
    const apexPattern = [7, 5, 6, 7];
    const noteIndex = this.scaleStep < 7 ? this.scaleStep : apexPattern[this.surfApexStep];
    const freq = spec.scaleHz[noteIndex % spec.scaleHz.length];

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
    const spec = this.getAudioSpec();
    const root = spec.scaleHz[4] * 1.5;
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

  triggerMilestone(tier: 1 | 2 | 3, atTime?: number): void {
    if (!this.ctx || !this.shardVoice) return;
    if (!this.isOffline && !this.effectiveAudio) return;
    const t = atTime ?? this.ctx.currentTime;
    const spec = this.getAudioSpec();
    const baseIdx = tier === 1 ? 2 : tier === 2 ? 4 : 6;
    const root = spec.scaleHz[baseIdx] * 1.5;
    const top = spec.scaleHz[Math.min(7, baseIdx + 1)] * 2.0;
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

    const spec = this.getAudioSpec();
    const bellPartials = [
      { freq: spec.scaleHz[7] * 2, delay: 0.008, detune: -4, decay: 0.52, peak: 0.072 },
      { freq: spec.scaleHz[7] * 3.09, delay: 0.014, detune: 5, decay: 0.46, peak: 0.056 },
      { freq: spec.scaleHz[7] * 4.02, delay: 0.022, detune: -3, decay: 0.42, peak: 0.044 },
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
      { freq: spec.scaleHz[7] * 2, delay: 0.018, peak: 0.085 },
      { freq: spec.scaleHz[5] * 2, delay: 0.068, peak: 0.074 },
      { freq: spec.scaleHz[2] * 2, delay: 0.132, peak: 0.064 },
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
    const spec = this.getAudioSpec();

    const notes = [
      { freq: spec.scaleHz[2] * 2, delay: 0, decay: 0.34, amp: 0.13 },
      { freq: spec.scaleHz[3] * 2, delay: 0.068, decay: 0.36, amp: 0.135 },
      { freq: spec.scaleHz[6] * 2, delay: 0.14, decay: 0.44, amp: 0.15 },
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
    const spec = this.getAudioSpec();

    const warpRatio = 1.12246;
    const chord = [
      { freq: spec.scaleHz[0] * 0.5, type: 'sine' as OscillatorType, amp: 0.14 },
      { freq: spec.scaleHz[0], type: 'triangle' as OscillatorType, amp: 0.1 },
      { freq: spec.scaleHz[2], type: 'sine' as OscillatorType, amp: 0.1 },
      { freq: spec.scaleHz[3], type: 'triangle' as OscillatorType, amp: 0.095 },
      { freq: spec.scaleHz[7], type: 'sine' as OscillatorType, amp: 0.1 },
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
    this.stopSafely(this.activeStemSource);
    this.activeStemSource = null;
    this.activeStemGain = null;
    this.stopSafely(this.pinkNoiseSource);
    this.pinkNoiseSource = null;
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
    for (const node of this.crashEchoNodes) {
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    }
    this.crashEchoIn = null;
    this.crashEchoDuckGain = null;
    this.crashEchoNodes = [];
    this.pluckPool = [];
    if (this.ctx && !this.isOffline) {
      void (this.ctx as AudioContext).close().catch(() => {});
    }
    this.ctx = null;
  }
}

/**
 * H4′ Worst-Case 60-Second Storm Harness Helper (runs inside Chromium OfflineAudioContext).
 * Loads `./audio/stem_ocean.mp3` via single AudioBufferSourceNode + executes 40 contacts/sec,
 * 3 crashes (with 80ms echo duck), velvet shimmer, shards, milestones, new-record & portal.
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
  stemDecoded: boolean;
  passed: boolean;
}> {
  const frameCount = Math.floor(durationS * sampleRate);
  const offlineCtx = new OfflineAudioContext(2, frameCount, sampleRate);
  const engine = new CushionAudioEngine(true, offlineCtx);
  engine.setDimension(1, 0);
  engine.setMusicMode('playing', 0);

  let stemDecoded = false;
  if (typeof fetch !== 'undefined') {
    const resp = await fetch('./audio/stem_ocean.mp3');
    if (resp.ok) {
      const arr = await resp.arrayBuffer();
      const buf = await offlineCtx.decodeAudioData(arr);
      engine.startOfflineStemBuffer(buf, 0);
      stemDecoded = true;
    }
  }

  let plucksAttempted = 0;
  let plucksTriggered = 0;

  for (let i = 0; i < durationS * 40; i++) {
    const t = 0.05 + i * 0.025;
    if (t >= durationS - 0.5) break;
    if (i % 120 === 0) {
      engine.setProgress(Math.min(1, t / durationS), t);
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
  const passed = stemDecoded && peakDbfs <= -1.0 && maxDeltaSample < 0.25 && realtimeRatio < 0.5;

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
    stemDecoded,
    passed,
  };
}
