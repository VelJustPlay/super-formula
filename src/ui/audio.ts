import type { FxKind } from '../game/engine';
import type { SessionSnapshot } from '../game/types';

/**
 * Lightweight procedural audio: engine note, ERS whine, tyre/wind noise and
 * race-control bleeps. No audio files are required.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private ersGain: GainNode | null = null;
  private ersOsc: OscillatorNode | null = null;
  private noiseGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private enabled = true;
  private voiceOn = true;
  private unlocked = false;
  private lastLights = 0;
  private voice: SpeechSynthesisVoice | null = null;

  constructor() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const reload = () => { this.voice = null; };
    try {
      if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', reload);
      else synth.onvoiceschanged = reload;
    } catch {
      // Speech is optional.
    }
  }

  /**
   * Pick the most natural English voice for the pit wall: neural / natural / enhanced
   * voices first, with a British, Australian or American accent, like a real team radio.
   */
  private pickVoice(): SpeechSynthesisVoice | null {
    let voices: SpeechSynthesisVoice[] = [];
    try {
      voices = window.speechSynthesis.getVoices();
    } catch {
      return null;
    }
    if (!voices.length) return null;
    const quality = ['natural', 'neural', 'premium', 'enhanced', 'siri'];
    const good = ['libby', 'sonia', 'serena', 'kate', 'samantha', 'aria', 'jenny', 'michelle', 'maya', 'emma', 'olivia', 'ava', 'allison', 'female', 'google', 'ryan', 'daniel', 'oliver'];
    const robotic = /(espeak|festival|pico|compact|robot|novelty|whisper|bells|bubbles|cellos|wobble|organ|trinoids|zarvox|albert|bad news|good news|jester|boing|superstar)/i;
    let best: SpeechSynthesisVoice | null = null;
    let bestScore = -1;
    for (const v of voices) {
      if (!/^en[-_]/i.test(v.lang)) continue;
      if (robotic.test(v.name)) continue;
      let score = 10;
      const name = v.name.toLowerCase();
      const q = quality.findIndex((w) => name.includes(w));
      if (q >= 0) score += 46 - q * 2;
      const hit = good.findIndex((w) => name.includes(w));
      if (hit >= 0) score += 22 - hit;
      if (/^en[-_](GB|IE|AU|NZ)/i.test(v.lang)) score += 10;
      else if (/^en[-_](US|CA)/i.test(v.lang)) score += 7;
      // Cloud voices are usually the higher quality neural voices.
      if (!v.localService) score += 3;
      if (v.default) score += 1;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  /** Say the text as a clear, natural radio call. */
  private speakNow(text: string): void {
    try {
      if (!this.enabled || !this.voiceOn) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
      const synth = window.speechSynthesis;
      const clean = text
        .replace(/(\d)\s*s\b/g, '$1 seconds')
        .replace(/(\d)\s*km\/h/gi, '$1 kilometres per hour')
        .replace(/\bP(\d+)\b/g, 'P $1')
        .replace(/\bQ(\d)\b/g, 'Q $1')
        .replace(/\bERS\b/g, 'E R S')
        .replace(/\bDRS\b/g, 'D R S')
        .replace(/\bFIA\b/g, 'F I A')
        .replace(/\bVSC\b/g, 'V S C')
        .replace(/\bDNF\b/g, 'D N F')
        .replace(/\bDSQ\b/g, 'disqualified')
        .replace(/%/g, ' percent')
        .replace(/\+/g, 'plus ')
        .replace(/—/g, '. ')
        .replace(/·/g, ', ')
        .replace(/→/g, ' to ');
      const u = new SpeechSynthesisUtterance(clean);
      const voice = this.voice ?? (this.voice = this.pickVoice());
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else {
        u.lang = 'en-GB';
      }
      u.rate = 0.98;
      u.pitch = 1.0;
      u.volume = 0.95;
      synth.speak(u);
    } catch {
      // Speech is optional. Ignore unsupported environments.
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(on ? 0.85 : 0, this.ctx.currentTime, 0.05);
    }
    if (!on) {
      this.muteRacing();
      this.stopVoice();
    }
  }

  /** Turn the pit wall mechanic's spoken voice on or off. */
  setVoice(on: boolean): void {
    this.voiceOn = on;
    if (!on) this.stopVoice();
  }

  private stopVoice(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch {
      // Speech is optional.
    }
  }

  /** Silence the engine, ERS and tyre noise at once. */
  private muteRacing(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const g of [this.engineGain, this.ersGain, this.noiseGain]) g?.gain.setTargetAtTime(0, t, 0.02);
    this.lastLights = 0;
  }

  /** Stop all race sound and the mechanic voice: end of race, pause, results or menu screens. */
  stopRace(): void {
    this.muteRacing();
    this.stopVoice();
  }

  /**
   * The mechanic reads a radio message aloud using the browser's built-in voice.
   * No audio is downloaded and no text leaves the device.
   */
  speak(text: string): void {
    if (!this.enabled || !this.voiceOn) return;
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
      const synth = window.speechSynthesis;
      // Do not let a backlog of calls build up: say only the newest message.
      synth.cancel();
      // Radio bleep, then the call. The short gap also keeps some browsers from
      // cutting off the start of the sentence after cancel().
      const hasAudio = !!this.ctx && !!this.master;
      if (hasAudio) this.tone(1180, 0.055, 'square', 0.028);
      window.setTimeout(() => this.speakNow(text), hasAudio ? 120 : 40);
    } catch {
      // Speech is optional. Ignore unsupported environments.
    }
  }

  /** Call from a user gesture (click/keydown/touch) to unlock Web Audio. */
  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? 0.85 : 0;
      this.master.connect(ctx.destination);

      // Engine tone: two detuned saw oscillators + sub.
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 700;
      this.engineFilter.Q.value = 1.4;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOscA = ctx.createOscillator();
      this.engineOscA.type = 'sawtooth';
      this.engineOscA.frequency.value = 70;
      this.engineOscB = ctx.createOscillator();
      this.engineOscB.type = 'square';
      this.engineOscB.frequency.value = 105;
      this.subOsc = ctx.createOscillator();
      this.subOsc.type = 'triangle';
      this.subOsc.frequency.value = 35;
      const bGain = ctx.createGain();
      bGain.gain.value = 0.35;
      this.engineOscA.connect(this.engineFilter);
      this.engineOscB.connect(bGain);
      bGain.connect(this.engineFilter);
      const subGain = ctx.createGain();
      subGain.gain.value = 0.8;
      this.subOsc.connect(subGain);
      subGain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOscA.start();
      this.engineOscB.start();
      this.subOsc.start();

      // ERS / turbo whine.
      this.ersOsc = ctx.createOscillator();
      this.ersOsc.type = 'sine';
      this.ersOsc.frequency.value = 1450;
      this.ersGain = ctx.createGain();
      this.ersGain.gain.value = 0;
      this.ersOsc.connect(this.ersGain);
      this.ersGain.connect(this.master);
      this.ersOsc.start();

      // Wind + tyre noise.
      const len = ctx.sampleRate * 1.5;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseSource = ctx.createBufferSource();
      this.noiseSource.buffer = buffer;
      this.noiseSource.loop = true;
      this.noiseFilter = ctx.createBiquadFilter();
      this.noiseFilter.type = 'bandpass';
      this.noiseFilter.frequency.value = 900;
      this.noiseFilter.Q.value = 0.7;
      this.noiseGain = ctx.createGain();
      this.noiseGain.gain.value = 0;
      this.noiseSource.connect(this.noiseFilter);
      this.noiseFilter.connect(this.noiseGain);
      this.noiseGain.connect(this.master);
      this.noiseSource.start();
      this.unlocked = true;
      if (ctx.state === 'suspended') void ctx.resume();
    } catch {
      // Audio is optional. Ignore unsupported environments.
    }
  }

  private tone(freq: number, duration: number, type: OscillatorType, gain: number, when = 0, slideTo?: number): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  update(snapshot: SessionSnapshot | null): void {
    if (!this.ctx) return;
    // No session (menu, results, end of race): stop the race sound completely.
    if (!snapshot) { this.stopRace(); return; }
    // Sound is off, or the game is paused, not racing or at the finish: no engine sound.
    if (!this.enabled || snapshot.paused || (snapshot.phase !== 'racing' && snapshot.phase !== 'lights')) {
      this.muteRacing();
      if (!this.enabled || snapshot.paused) this.stopVoice();
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const active = !!snapshot && !snapshot.paused && (snapshot.phase === 'racing' || snapshot.phase === 'lights');
    const speed = snapshot?.player.speedKmh ?? 0;
    const throttle = active && snapshot?.phase === 'racing' ? snapshot.player.throttle : snapshot?.phase === 'lights' ? 0.35 : 0;
    const boost = active && snapshot?.player.overtakeActive ? 1 : 0;
    const norm = Math.min(1, speed / 340);
    const rpm = 0.18 + norm * 0.82;
    const f = 58 + Math.pow(rpm, 1.15) * 255 + throttle * 18;
    this.engineOscA?.frequency.setTargetAtTime(f, now, 0.05);
    this.engineOscB?.frequency.setTargetAtTime(f * 1.505, now, 0.05);
    this.subOsc?.frequency.setTargetAtTime(f * 0.5, now, 0.06);
    this.engineFilter?.frequency.setTargetAtTime(420 + rpm * 1900 + throttle * 650, now, 0.07);
    const vol = active ? 0.06 + throttle * 0.06 + norm * 0.045 : 0;
    this.engineGain?.gain.setTargetAtTime(vol, now, 0.08);
    this.ersOsc?.frequency.setTargetAtTime(1050 + rpm * 1250 + boost * 180, now, 0.05);
    this.ersGain?.gain.setTargetAtTime(active ? 0.008 + norm * 0.012 + boost * 0.035 : 0, now, 0.07);
    this.noiseGain?.gain.setTargetAtTime(active ? norm * 0.035 + (snapshot?.wetness ?? 0) * 0.012 : 0, now, 0.1);
    this.noiseFilter?.frequency.setTargetAtTime(500 + norm * 1100, now, 0.1);

    if (snapshot && snapshot.phase === 'lights') {
      if (snapshot.lightsOn > this.lastLights) {
        this.tone(620, 0.1, 'square', 0.05);
      }
      this.lastLights = snapshot.lightsOn;
    } else if (snapshot && snapshot.lightsOut && this.lastLights > 0) {
      this.lastLights = 0;
      this.tone(920, 0.2, 'square', 0.07);
      this.tone(1380, 0.3, 'square', 0.06, 0.08);
    }
  }

  fx(kind: FxKind, strength = 1): void {
    if (!this.ctx || !this.enabled) return;
    switch (kind) {
      case 'impact':
        this.tone(95, 0.22, 'sawtooth', 0.12 * strength, 0, 45);
        this.tone(180, 0.1, 'square', 0.05 * strength);
        break;
      case 'pit':
      case 'radio':
        this.tone(1180, 0.055, 'square', 0.035);
        this.tone(1480, 0.06, 'square', 0.03, 0.07);
        break;
      case 'penalty':
        this.tone(330, 0.15, 'square', 0.06);
        this.tone(247, 0.24, 'square', 0.06, 0.16);
        break;
      case 'lap':
        this.tone(990, 0.08, 'sine', 0.05);
        break;
      case 'overtake':
        this.tone(700, 0.12, 'sawtooth', 0.04, 0, 1300);
        break;
      case 'finish':
        this.tone(660, 0.16, 'triangle', 0.08);
        this.tone(880, 0.18, 'triangle', 0.08, 0.14);
        this.tone(1320, 0.36, 'triangle', 0.09, 0.29);
        break;
      case 'countdown':
        // Handled in update() once per new light.
        break;
      case 'lights':
        break;
    }
  }

  uiClick(): void {
    this.unlock();
    this.tone(760, 0.045, 'sine', 0.035);
  }

  uiBack(): void {
    this.tone(420, 0.06, 'sine', 0.03);
  }

  uiConfirm(): void {
    this.tone(640, 0.07, 'triangle', 0.05);
    this.tone(960, 0.12, 'triangle', 0.05, 0.07);
  }
}
