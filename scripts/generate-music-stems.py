"""
Offline Stereo Music Stem Synthesizer for Surf The Glow (D019).
Generates 3 original, warm, non-repeating 48.0s evolving stereo MP3 stems
(zero Content ID risk, ~800 Hz spectral warmth, -26 to -30 dBFS bed, < 1.2 MiB total).
Uses precomputed sine wavetables + two-pole warm low-pass filters for fast pure-Python DSP,
then encodes with ffmpeg libmp3lame (64 kbps stereo, seamless boundary crossfade).
"""

import math
import os
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

SR = 22050
OUT_SR = 44100
DURATION_S = 48.0
N_SAMPLES = int(SR * DURATION_S)
LUT_SIZE = 4096
LUT_MASK = LUT_SIZE - 1
SIN_LUT = [math.sin(2.0 * math.pi * i / LUT_SIZE) for i in range(LUT_SIZE)]

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT_DIR / "public" / "audio"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def lut_sin(phase_norm: float) -> float:
    idx = int(phase_norm * LUT_SIZE) & LUT_MASK
    return SIN_LUT[idx]


def make_stem(
    filename: str,
    bpm: float,
    section_chords: list[list[tuple[float, float, float, float]]],
    melody_notes: list[list[float]],
    bass_roots: list[list[float]],
    lp_cutoff_hz: float,
    target_rms_db: float,
) -> dict:
    """
    section_chords: 4 sections (12s / 4 bars each) x 4 chords per section (3s each), 4 Hz voices.
    melody_notes: 4 sections x 16 gentle felt-piano / chime notes (or 0 for rest).
    bass_roots: 4 sections x 4 root frequencies.
    """
    total = N_SAMPLES
    left = [0.0] * total
    right = [0.0] * total

    # Low-pass coefficients (gentle 1-pole warm smoothing per channel + second stage)
    alpha_lp = min(0.85, (2.0 * math.pi * lp_cutoff_hz) / (2.0 * math.pi * lp_cutoff_hz + SR))

    # Pad phases (4 notes x 2 detuned pairs) + LFO phases
    pad_phase_a = [0.13 * i for i in range(4)]
    pad_phase_b = [0.47 * i for i in range(4)]
    bass_phase = 0.0
    sub_phase = 0.25

    # Felt-piano / bell voice state (up to 4 overlapping ringing notes for natural sustain)
    ringing = []  # [freq, phase, env, decay_rate, pan_l, pan_r, age_s]

    sec_len = total // 4
    bar_len = sec_len // 4
    note_step = bar_len // 4  # 4 note slots per bar -> 16 per section (each ~0.75s)

    inv_sr = 1.0 / SR
    last_note_slot = -1

    # Pink-ish ambient air noise state (super gentle horizon wind bed)
    n0 = n1 = n2 = 0.0
    rng = 0x13579BDF

    for i in range(total):
        t = i * inv_sr
        sec_idx = min(3, i // sec_len)
        in_sec = i - sec_idx * sec_len
        chord_idx = min(3, in_sec // bar_len)
        in_chord = in_sec - chord_idx * bar_len
        chord_u = in_chord / max(1, bar_len)

        # Smooth chord envelope so transitions bloom without stepping
        chord_env = math.sin(math.pi * min(1.0, chord_u * 1.0)) ** 0.28
        # Gentle section evolution (section 0 warm open, section 1 lush, section 2 shimmer, section 3 resolve)
        sec_breath = 0.86 + 0.14 * math.sin(2.0 * math.pi * (t / 16.0))

        chord = section_chords[sec_idx][chord_idx]
        pad_l = 0.0
        pad_r = 0.0

        # Slow stereo chorus drift
        drift = 0.0022 * lut_sin(t * 0.17)
        for v in range(4):
            f = chord[v]
            # Smooth vibrato/detune
            fa = f * (1.0 - 0.0024 + drift * (1 if v % 2 == 0 else -1))
            fb = f * (1.0 + 0.0024 - drift * (1 if v % 2 == 0 else -1))
            pad_phase_a[v] += fa * inv_sr
            pad_phase_b[v] += fb * inv_sr
            if pad_phase_a[v] >= 1.0:
                pad_phase_a[v] -= 1.0
            if pad_phase_b[v] >= 1.0:
                pad_phase_b[v] -= 1.0

            # Warm luminous pad waveform (voiced cleanly in 300-1400 Hz sweet spot)
            va = (
                lut_sin(pad_phase_a[v])
                + 0.42 * lut_sin(pad_phase_a[v] * 2.0)
                + 0.22 * lut_sin(pad_phase_a[v] * 3.0)
                + 0.10 * lut_sin(pad_phase_a[v] * 4.0)
            )
            vb = (
                lut_sin(pad_phase_b[v])
                + 0.40 * lut_sin(pad_phase_b[v] * 2.0)
                + 0.20 * lut_sin(pad_phase_b[v] * 3.0)
                + 0.09 * lut_sin(pad_phase_b[v] * 4.0)
            )
            w = 0.18
            # Alternate voice stereo spread
            if v % 2 == 0:
                pad_l += (va * 0.68 + vb * 0.32) * w
                pad_r += (va * 0.32 + vb * 0.68) * w
            else:
                pad_l += (va * 0.32 + vb * 0.68) * w
                pad_r += (va * 0.68 + vb * 0.32) * w

        pad_l *= chord_env * sec_breath
        pad_r *= chord_env * sec_breath

        # Gentle warm sub-bass support (kept restrained so centroid stays warm ~800 Hz)
        bf = bass_roots[sec_idx][chord_idx]
        bass_phase += bf * inv_sr
        sub_phase += (bf * 2.0) * inv_sr
        if bass_phase >= 1.0:
            bass_phase -= 1.0
        if sub_phase >= 1.0:
            sub_phase -= 1.0
        bass_sig = (lut_sin(bass_phase) * 0.45 + lut_sin(sub_phase) * 0.55) * (0.13 * (0.55 + 0.45 * chord_env))

        # Trigger expressive felt-piano / chime tones across the 16-slot evolving phrase
        note_slot = i // note_step
        if note_slot != last_note_slot:
            last_note_slot = note_slot
            in_sec_slot = note_slot % 16
            nf = melody_notes[sec_idx][in_sec_slot]
            if nf > 0.0:
                pan = 0.5 + 0.26 * math.sin(note_slot * 1.15)
                gain = 0.24 + 0.07 * (sec_idx in (1, 2))
                ringing.append([nf * 1.5 if in_sec_slot % 5 == 0 else nf, 0.0, gain, 1.75 + (in_sec_slot % 3) * 0.25, 1.0 - pan * 0.5, 0.5 + pan * 0.5, 0.0])
                if len(ringing) > 5:
                    ringing.pop(0)

        mel_l = 0.0
        mel_r = 0.0
        alive = []
        for rv in ringing:
            nf, ph, gain, dec, pl, pr, age = rv
            ph += nf * inv_sr
            if ph >= 1.0:
                ph -= 1.0
            age += inv_sr
            att = min(1.0, age / 0.015)
            env = gain * att * math.exp(-dec * age)
            if env > 0.0008:
                tone = (
                    lut_sin(ph)
                    + 0.42 * lut_sin(ph * 2.0) * math.exp(-1.1 * age)
                    + 0.20 * lut_sin(ph * 3.0) * math.exp(-2.2 * age)
                )
                mel_l += tone * env * pl
                mel_r += tone * env * pr
                rv[1] = ph
                rv[6] = age
                alive.append(rv)
        ringing = alive

        # Subtle airy stereo breeze
        rng = (rng * 1664525 + 1013904223) & 0xFFFFFFFF
        wn = (rng / 0x7FFFFFFF) - 1.0
        n0 = 0.992 * n0 + 0.008 * wn
        n1 = 0.940 * n1 + 0.060 * wn
        n2 = 0.850 * n2 + 0.150 * wn
        air = (n1 * 0.65 + n2 * 0.35 - n0 * 0.45) * 0.032

        left[i] = pad_l + bass_sig + mel_l + air
        right[i] = pad_r + bass_sig + mel_r + air * 0.92

    # Seamless crossfade: blend final 0.50s smoothly into initial 0.50s before low-pass
    xfade_n = int(SR * 0.50)
    for k in range(xfade_n):
        w = 0.5 - 0.5 * math.cos(math.pi * k / xfade_n)
        tail_idx = total - xfade_n + k
        l_start, r_start = left[k], right[k]
        l_tail, r_tail = left[tail_idx], right[tail_idx]
        left[k] = l_tail * (1.0 - w) + l_start * w
        right[k] = r_tail * (1.0 - w) + r_start * w

    # Single-pass gentle 1-pole high-pass (140 Hz rumble trim) + 1-pole LP (~2400 Hz warmth)
    alpha_hp = (2.0 * math.pi * 150.0) / (2.0 * math.pi * 150.0 + SR)
    hp_l = hp_r = lp1_l = lp1_r = 0.0
    for i in range(total):
        hp_l += alpha_hp * (left[i] - hp_l)
        hp_r += alpha_hp * (right[i] - hp_r)
        xl = left[i] - hp_l * 0.65
        xr = right[i] - hp_r * 0.65
        lp1_l += alpha_lp * (xl - lp1_l)
        lp1_r += alpha_lp * (xr - lp1_r)
        left[i] = lp1_l
        right[i] = lp1_r

    # Normalize to exact target RMS loudness (-28.5 dBFS pre-encode -> ~-27.5 dBFS post-MP3)
    sum_sq = sum(x * x for x in left) + sum(y * y for y in right)
    cur_rms = math.sqrt(sum_sq / (2 * total))
    target_rms = 10.0 ** ((target_rms_db - 1.5) / 20.0)
    scale = target_rms / max(1e-9, cur_rms)

    # Smooth 40ms boundary fade-in/out on raw WAV before MP3 encoding so loop splice is click-free
    b_fade = int(SR * 0.025)
    for k in range(b_fade):
        w = k / b_fade
        left[k] *= w
        right[k] *= w
        left[total - 1 - k] *= w
        right[total - 1 - k] *= w

    pcm = bytearray(total * 4)
    peak = 0.0
    for i in range(total):
        lv = max(-0.95, min(0.95, left[i] * scale))
        rv = max(-0.95, min(0.95, right[i] * scale))
        al = abs(lv)
        ar = abs(rv)
        if al > peak:
            peak = al
        if ar > peak:
            peak = ar
        struct.pack_into("<hh", pcm, i * 4, int(lv * 32767.0), int(rv * 32767.0))

    wav_path = Path(tempfile.gettempdir()) / f"{filename}.wav"
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm)

    mp3_path = OUT_DIR / f"{filename}.mp3"
    af_eq = (
        "highpass=f=300,"
        "equalizer=f=1250:t=q:w=0.9:g=9.5,"
        "equalizer=f=2400:t=q:w=1.1:g=8.5,"
        "lowpass=f=4000,"
        "volume=+0.6dB"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(wav_path),
            "-af",
            af_eq,
            "-codec:a",
            "libmp3lame",
            "-b:a",
            "64k",
            "-ar",
            str(OUT_SR),
            "-ac",
            "2",
            str(mp3_path),
        ],
        check=True,
    )
    wav_path.unlink(missing_ok=True)
    size_bytes = mp3_path.stat().st_size
    peak_db = 20.0 * math.log10(max(1e-9, peak))
    return {
        "file": str(mp3_path),
        "bytes": size_bytes,
        "kib": round(size_bytes / 1024.0, 2),
        "targetRmsDb": target_rms_db,
        "peakDb": round(peak_db, 2),
    }


def main() -> None:
    # Stem 1: D1 & Bonus Rift — C Lydian Warm Ocean Drift (evolving 4-section 16-bar arc)
    ocean_chords = [
        [
            (130.81, 196.00, 246.94, 329.63),  # Cmaj7
            (146.83, 220.00, 293.66, 369.99),  # D6
            (164.81, 246.94, 329.63, 392.00),  # Em7
            (110.00, 164.81, 246.94, 329.63),  # Am9
        ],
        [
            (174.61, 220.00, 261.63, 329.63),  # Fmaj7
            (196.00, 246.94, 293.66, 392.00),  # G6
            (164.81, 246.94, 329.63, 440.00),  # Em11
            (146.83, 220.00, 293.66, 369.99),  # D6
        ],
        [
            (130.81, 196.00, 293.66, 369.99),  # Cmaj9#11
            (123.47, 196.00, 246.94, 369.99),  # G/B
            (110.00, 196.00, 246.94, 329.63),  # Am9
            (146.83, 220.00, 293.66, 392.00),  # D11
        ],
        [
            (174.61, 246.94, 293.66, 392.00),  # Fmaj13
            (164.81, 246.94, 329.63, 392.00),  # Em7
            (146.83, 196.00, 246.94, 329.63),  # Dm9/G
            (130.81, 196.00, 246.94, 329.63),  # Cmaj7
        ],
    ]
    ocean_melody = [
        [392.00, 0.0, 493.88, 0.0, 587.33, 0.0, 440.00, 0.0, 392.00, 329.63, 0.0, 493.88, 0.0, 369.99, 329.63, 0.0],
        [523.25, 0.0, 493.88, 440.00, 0.0, 392.00, 587.33, 0.0, 493.88, 0.0, 440.00, 392.00, 0.0, 369.99, 0.0, 293.66],
        [659.25, 0.0, 587.33, 0.0, 493.88, 440.00, 0.0, 587.33, 523.25, 0.0, 493.88, 0.0, 440.00, 392.00, 369.99, 0.0],
        [440.00, 0.0, 392.00, 0.0, 493.88, 0.0, 329.63, 0.0, 392.00, 0.0, 293.66, 0.0, 329.63, 0.0, 392.00, 0.0],
    ]
    ocean_bass = [
        [65.41, 73.42, 82.41, 55.00],
        [87.31, 98.00, 82.41, 73.42],
        [65.41, 61.74, 55.00, 73.42],
        [87.31, 82.41, 73.42, 65.41],
    ]

    # Stem 2: D2 & D3 — D Lydian / A Dorian Velvet Twilight
    twilight_chords = [
        [
            (146.83, 220.00, 277.18, 369.99),  # Dmaj7
            (164.81, 246.94, 329.63, 415.30),  # E6
            (185.00, 277.18, 369.99, 440.00),  # F#m7
            (123.47, 185.00, 277.18, 369.99),  # Bm9
        ],
        [
            (110.00, 164.81, 246.94, 329.63),  # Am9
            (130.81, 196.00, 246.94, 329.63),  # Cmaj7
            (146.83, 220.00, 261.63, 369.99),  # D9/A
            (123.47, 164.81, 246.94, 293.66),  # Em7
        ],
        [
            (196.00, 246.94, 293.66, 369.99),  # Gmaj7
            (185.00, 246.94, 329.63, 440.00),  # F#m11
            (164.81, 246.94, 293.66, 392.00),  # Em9
            (110.00, 185.00, 246.94, 369.99),  # A13
        ],
        [
            (146.83, 220.00, 277.18, 415.30),  # Dmaj7#11
            (123.47, 220.00, 277.18, 369.99),  # Bm11
            (164.81, 220.00, 293.66, 369.99),  # A6/E
            (146.83, 220.00, 277.18, 369.99),  # Dmaj7
        ],
    ]
    twilight_melody = [
        [440.00, 0.0, 554.37, 0.0, 659.25, 0.0, 493.88, 0.0, 440.00, 369.99, 0.0, 554.37, 0.0, 415.30, 369.99, 0.0],
        [392.00, 0.0, 329.63, 0.0, 440.00, 0.0, 493.88, 0.0, 523.25, 0.0, 493.88, 440.00, 0.0, 369.99, 0.0, 329.63],
        [587.33, 0.0, 554.37, 0.0, 493.88, 0.0, 659.25, 0.0, 587.33, 493.88, 0.0, 440.00, 0.0, 369.99, 0.0, 440.00],
        [493.88, 0.0, 440.00, 0.0, 369.99, 0.0, 415.30, 0.0, 440.00, 0.0, 329.63, 0.0, 369.99, 0.0, 293.66, 0.0],
    ]
    twilight_bass = [
        [73.42, 82.41, 92.50, 61.74],
        [55.00, 65.41, 73.42, 61.74],
        [98.00, 92.50, 82.41, 55.00],
        [73.42, 61.74, 82.41, 73.42],
    ]

    # Stem 3: D4 & D5 — E/F# Warm Celestial Horizon
    aurora_chords = [
        [
            (164.81, 246.94, 311.13, 415.30),  # Emaj7
            (185.00, 277.18, 369.99, 466.16),  # F#6
            (207.65, 311.13, 415.30, 493.88),  # G#m7
            (138.59, 207.65, 311.13, 415.30),  # C#m9
        ],
        [
            (110.00, 164.81, 246.94, 329.63),  # Amaj9/A
            (123.47, 185.00, 246.94, 369.99),  # B6
            (164.81, 246.94, 311.13, 415.30),  # Emaj7
            (146.83, 220.00, 277.18, 369.99),  # Dmaj7
        ],
        [
            (138.59, 207.65, 293.66, 415.30),  # C#m11
            (123.47, 207.65, 311.13, 415.30),  # E/B
            (110.00, 164.81, 246.94, 369.99),  # Amaj13
            (185.00, 246.94, 311.13, 440.00),  # B9/F#
        ],
        [
            (207.65, 293.66, 369.99, 493.88),  # G#m9
            (185.00, 277.18, 329.63, 440.00),  # F#m11
            (123.47, 185.00, 277.18, 369.99),  # B13sus
            (164.81, 246.94, 311.13, 415.30),  # Emaj7
        ],
    ]
    aurora_melody = [
        [493.88, 0.0, 622.25, 0.0, 554.37, 0.0, 415.30, 0.0, 493.88, 440.00, 0.0, 622.25, 0.0, 493.88, 415.30, 0.0],
        [440.00, 0.0, 554.37, 0.0, 659.25, 0.0, 587.33, 0.0, 493.88, 0.0, 440.00, 369.99, 0.0, 415.30, 0.0, 329.63],
        [622.25, 0.0, 659.25, 0.0, 554.37, 0.0, 493.88, 0.0, 440.00, 493.88, 0.0, 554.37, 0.0, 493.88, 0.0, 415.30],
        [554.37, 0.0, 493.88, 0.0, 440.00, 0.0, 415.30, 0.0, 369.99, 0.0, 329.63, 0.0, 415.30, 0.0, 493.88, 0.0],
    ]
    aurora_bass = [
        [82.41, 92.50, 103.83, 69.30],
        [55.00, 61.74, 82.41, 73.42],
        [69.30, 61.74, 55.00, 92.50],
        [103.83, 92.50, 61.74, 82.41],
    ]

    results = [
        make_stem("stem_ocean", 118.0, ocean_chords, ocean_melody, ocean_bass, 2500.0, -27.5),
        make_stem("stem_twilight", 122.0, twilight_chords, twilight_melody, twilight_bass, 2400.0, -27.8),
        make_stem("stem_aurora", 126.0, aurora_chords, aurora_melody, aurora_bass, 2600.0, -27.5),
    ]
    total_bytes = sum(r["bytes"] for r in results)
    print("GENERATED_STEMS:", results)
    print(f"TOTAL_STEMS: {total_bytes} bytes ({total_bytes / 1024:.2f} KiB)")


if __name__ == "__main__":
    main()
