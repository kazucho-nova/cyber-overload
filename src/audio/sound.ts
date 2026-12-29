export type BgmMood = 'TITLE' | 'NORMAL' | 'BOSS' | 'FEVER' | 'SLOW';

// D minor / cyber pentatonic frequencies
const PENTATONIC = [
  293.66, 349.23, 392.0, 440.0, 523.25,
  587.33, 698.46, 783.99, 880.0, 1046.5,
  1174.66, 1396.91, 1567.98, 1760.0,
];

const BASS_NOTES = [73.42, 73.42, 87.31, 73.42, 65.41, 65.41, 82.41, 65.41];
const ARP_PATTERN = [0, 3, 5, 7, 5, 3, 4, 2, 0, 3, 7, 9, 8, 7, 5, 3];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private seGain: GainNode | null = null;

  private bgmMuted = false;
  private seMuted = false;
  private hapticsEnabled = true;

  private mood: BgmMood = 'TITLE';
  private stepIndex = 0;
  private stepAccum = 0;
  private lastCoinTime = 0;
  private coinPitchStep = 0;
  private lastGrazeTime = 0;

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.bgmFilter = this.ctx.createBiquadFilter();
      this.bgmFilter.type = 'lowpass';
      this.bgmFilter.frequency.value = 420;
      this.bgmFilter.Q.value = 2.8;

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmMuted ? 0 : 0.24;
      this.bgmFilter.connect(this.bgmGain);
      this.bgmGain.connect(this.masterGain);

      this.seGain = this.ctx.createGain();
      this.seGain.gain.value = this.seMuted ? 0 : 0.52;
      this.seGain.connect(this.masterGain);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMute(bgmMuted: boolean, seMuted: boolean): void {
    this.bgmMuted = bgmMuted;
    this.seMuted = seMuted;
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(bgmMuted ? 0 : 0.24, this.ctx.currentTime, 0.04);
    }
    if (this.seGain && this.ctx) {
      this.seGain.gain.setTargetAtTime(seMuted ? 0 : 0.52, this.ctx.currentTime, 0.02);
    }
  }

  setHaptics(enabled: boolean): void {
    this.hapticsEnabled = enabled;
  }

  setMood(mood: BgmMood): void {
    this.mood = mood;
    if (!this.bgmFilter || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (mood === 'TITLE') {
      this.bgmFilter.frequency.setTargetAtTime(380, t, 0.2);
      this.bgmFilter.Q.setTargetAtTime(2.5, t, 0.2);
    } else if (mood === 'SLOW') {
      this.bgmFilter.frequency.setTargetAtTime(320, t, 0.08);
      this.bgmFilter.Q.setTargetAtTime(4.0, t, 0.08);
    } else if (mood === 'NORMAL') {
      this.bgmFilter.frequency.setTargetAtTime(1650, t, 0.12);
      this.bgmFilter.Q.setTargetAtTime(2.2, t, 0.12);
    } else if (mood === 'BOSS') {
      this.bgmFilter.frequency.setTargetAtTime(2600, t, 0.12);
      this.bgmFilter.Q.setTargetAtTime(3.6, t, 0.12);
    } else if (mood === 'FEVER') {
      this.bgmFilter.frequency.setTargetAtTime(5200, t, 0.08);
      this.bgmFilter.Q.setTargetAtTime(3.0, t, 0.08);
    }
  }

  vibrate(pattern: number | number[]): void {
    if (!this.hapticsEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore unsupported vibration errors
      }
    }
  }

  update(dt: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.bgmMuted || !this.bgmFilter) return;

    const bpm =
      this.mood === 'BOSS' ? 156 :
      this.mood === 'FEVER' ? 148 :
      this.mood === 'SLOW' ? 92 :
      this.mood === 'NORMAL' ? 132 : 112;

    const stepDur = 60 / bpm / 4; // 16th note
    this.stepAccum += dt;
    while (this.stepAccum >= stepDur) {
      this.stepAccum -= stepDur;
      this.playBgmStep(this.stepIndex);
      this.stepIndex = (this.stepIndex + 1) % 32;
    }
  }

  private playBgmStep(step: number): void {
    if (!this.ctx || !this.bgmFilter) return;
    const now = this.ctx.currentTime;
    const pitchMult = this.mood === 'SLOW' ? 0.78 : this.mood === 'BOSS' ? 1.06 : 1.0;

    // Kick on 4-on-the-floor
    if (step % 4 === 0 && this.mood !== 'SLOW') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140 * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.11);
      g.gain.setValueAtTime(0.45, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g);
      g.connect(this.bgmFilter);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    // Bass pulse on 8th notes
    if (step % 2 === 0) {
      const bassIdx = Math.floor(step / 4) % BASS_NOTES.length;
      const baseFreq = BASS_NOTES[bassIdx] * pitchMult * (this.mood === 'BOSS' && step % 8 >= 4 ? 1.122 : 1);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq, now);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(g);
      g.connect(this.bgmFilter);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    // Arpeggio synth
    if (this.mood !== 'TITLE' || step % 2 === 0) {
      const arpNoteIdx = ARP_PATTERN[step % ARP_PATTERN.length];
      const freq = PENTATONIC[arpNoteIdx % PENTATONIC.length] * 0.5 * pitchMult;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = this.mood === 'FEVER' ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(this.mood === 'FEVER' ? 0.11 : 0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(g);
      g.connect(this.bgmFilter);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    // Hi-hat tick
    if (step % 2 === 1 && (this.mood === 'NORMAL' || this.mood === 'BOSS' || this.mood === 'FEVER')) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(this.mood === 'FEVER' ? 6800 : 5200, now);
      g.gain.setValueAtTime(0.025, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      osc.connect(g);
      g.connect(this.bgmFilter);
      osc.start(now);
      osc.stop(now + 0.032);
    }
  }

  playGraze(chain: number): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGrazeTime < 0.028) return;
    this.lastGrazeTime = now;

    const note = PENTATONIC[chain % PENTATONIC.length];
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(note, now);
    osc.frequency.exponentialRampToValueAtTime(note * 1.18, now + 0.05);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.seGain);
    osc.start(now);
    osc.stop(now + 0.1);

    if (chain % 4 === 0) this.vibrate(10);
  }

  playCoin(): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCoinTime < 0.03) return;
    if (now - this.lastCoinTime > 0.35) {
      this.coinPitchStep = 0;
    } else {
      this.coinPitchStep = Math.min(this.coinPitchStep + 1, PENTATONIC.length - 1);
    }
    this.lastCoinTime = now;

    const freq = PENTATONIC[Math.min(4 + Math.floor(this.coinPitchStep * 0.7), PENTATONIC.length - 1)];
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.setValueAtTime(freq * 1.25, now + 0.032);
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(g);
    g.connect(this.seGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playShoot(): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.04);
    g.gain.setValueAtTime(0.028, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(this.seGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playExplosion(big = false): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    const dur = big ? 0.38 : 0.16;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(big ? 160 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + dur);
    g.gain.setValueAtTime(big ? 0.3 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.seGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);

    if (big) this.vibrate([30, 20, 50]);
  }

  playEmpDrop(): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;

    // Massive bass drop + shimmer
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.55);
    g.gain.setValueAtTime(0.4, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    osc.connect(g);
    g.connect(this.seGain);
    osc.start(now);
    osc.stop(now + 0.65);

    const osc2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now);
    osc2.frequency.exponentialRampToValueAtTime(1760, now + 0.18);
    g2.gain.setValueAtTime(0.2, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc2.connect(g2);
    g2.connect(this.seGain);
    osc2.start(now);
    osc2.stop(now + 0.44);

    this.vibrate([45, 25, 80]);
  }

  playBossWarning(): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const start = now + i * 0.34;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, start);
      osc.frequency.linearRampToValueAtTime(760, start + 0.16);
      osc.frequency.linearRampToValueAtTime(420, start + 0.3);
      g.gain.setValueAtTime(0.2, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      osc.connect(g);
      g.connect(this.seGain);
      osc.start(start);
      osc.stop(start + 0.33);
    }
    this.vibrate([80, 40, 80, 40, 120]);
  }

  playHit(): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.25);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.seGain);
    osc.start(now);
    osc.stop(now + 0.3);
    this.vibrate([60, 30, 60]);
  }

  playLevelUp(): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    const notes = [440, 587.33, 698.46, 880, 1174.66];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.seGain) return;
      const start = now + idx * 0.048;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.18, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(g);
      g.connect(this.seGain);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  playLaserWarn(): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.linearRampToValueAtTime(1480, now + 0.12);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.seGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playNearMiss(): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046, now);
    osc.frequency.exponentialRampToValueAtTime(1760, now + 0.14);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.seGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playDecryptReveal(rarity: 'COMMON' | 'RARE' | 'EPIC' | 'MYTHIC'): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    const chord =
      rarity === 'MYTHIC' ? [523.25, 659.25, 783.99, 1046.5, 1318.5] :
      rarity === 'EPIC' ? [440, 554.37, 659.25, 880] :
      rarity === 'RARE' ? [392, 493.88, 587.33] :
      [330, 440];
    chord.forEach((f, i) => {
      if (!this.ctx || !this.seGain) return;
      const start = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = rarity === 'MYTHIC' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.18, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(g);
      g.connect(this.seGain);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }

  playClick(): void {
    if (!this.ctx || !this.seGain || this.seMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(820, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.seGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}
