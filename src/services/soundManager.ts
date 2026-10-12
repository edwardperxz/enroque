/**
 * Sound Manager para ENROQUE
 * Genera sonidos proceduralmente con Web Audio API
 * No requiere archivos de audio externos
 */

type SoundName =
  | 'move'
  | 'capture'
  | 'card-draw'
  | 'special-card'
  | 'king-capture'
  | 'victory'
  | 'defeat'
  | 'button-click'
  | 'copy-code'
  | 'opponent-joined'
  | 'check'
  | 'wild-draw'
  | 'wild-apply'
  | 'wild-deck'
  | 'draw'
  | 'timer-warning'
  | 'block';

class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume: number = 0.5;
  private muted: boolean = false;
  private initialized: boolean = false;

  /**
   * Inicializa el AudioContext (debe llamarse después de interacción del usuario)
   */
  init(): void {
    if (this.initialized) return;

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.initialized = true;
    } catch (e) {
      console.warn('Web Audio API no disponible');
    }
  }

  /**
   * Reproduce un sonido por nombre
   */
  play(name: SoundName): void {
    if (this.muted || !this.initialized || !this.ctx) return;

    // Resume context if suspended (browser policy)
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    switch (name) {
      case 'move': this.playMove(); break;
      case 'capture': this.playCapture(); break;
      case 'card-draw': this.playCardDraw(); break;
      case 'special-card': this.playSpecialCard(); break;
      case 'king-capture': this.playKingCapture(); break;
      case 'victory': this.playVictory(); break;
      case 'defeat': this.playDefeat(); break;
      case 'button-click': this.playButtonClick(); break;
      case 'copy-code': this.playCopyCode(); break;
      case 'opponent-joined': this.playOpponentJoined(); break;
      case 'check': this.playCheck(); break;
      case 'wild-draw': this.playWildDraw(); break;
      case 'wild-apply': this.playWildApply(); break;
      case 'wild-deck': this.playWildDeck(); break;
      case 'draw': this.playDraw(); break;
      case 'timer-warning': this.playTimerWarning(); break;
      case 'block': this.playBlock(); break;
    }
  }

  // ==========================================
  // UTILIDADES
  // ==========================================

  /**
   * Genera un buffer de ruido moldeado exponencialmente
   */
  private createNoiseBuffer(duration: number, decay: number = 0.2): AudioBuffer {
    const sr = this.ctx!.sampleRate;
    const len = sr * duration;
    const buffer = this.ctx!.createBuffer(1, len, sr);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * decay));
    }
    return buffer;
  }

  /**
   * Frecuencia aleatoria en un rango para variación natural
   */
  private randomFreq(center: number, range: number = 50): number {
    return center + (Math.random() - 0.5) * range;
  }

  // ==========================================
  // SONIDOS INDIVIDUALES
  // ==========================================

  /**
   * Click de madera suave - mover pieza
   * Mejorado: dos capas de resonancia + ruido filtrado para textura de madera
   */
  private playMove(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const freq = this.randomFreq(600, 200);

    // Capa 1: resonancia principal (madera hueca)
    const osc1 = this.ctx.createOscillator();
    const gain1 = this.ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t);
    osc1.frequency.exponentialRampToValueAtTime(freq * 0.5, t + 0.06);
    gain1.gain.setValueAtTime(0.25, t);
    gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc1.connect(gain1);
    gain1.connect(this.masterGain);
    osc1.start(t);
    osc1.stop(t + 0.1);

    // Capa 2: armónico agudo breve (brillo del click)
    const osc2 = this.ctx.createOscillator();
    const gain2 = this.ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2.5, t);
    osc2.frequency.exponentialRampToValueAtTime(freq * 1.2, t + 0.03);
    gain2.gain.setValueAtTime(0.1, t);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    osc2.connect(gain2);
    gain2.connect(this.masterGain);
    osc2.start(t);
    osc2.stop(t + 0.04);

    // Capa 3: ruido filtrado (textura de madera)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.06, 0.4);
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.value = 1200;
    nFilter.Q.value = 3;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.15, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
  }

  /**
   * Impacto grave - captura de pieza
   * Mejorado: sub-bass + crunch de ruido + resonancia metálica breve
   */
  private playCapture(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Sub-bass: golpe profundo
    const osc1 = this.ctx.createOscillator();
    const gain1 = this.ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(150, t);
    osc1.frequency.exponentialRampToValueAtTime(40, t + 0.3);
    gain1.gain.setValueAtTime(0.5, t);
    gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc1.connect(gain1);
    gain1.connect(this.masterGain);
    osc1.start(t);
    osc1.stop(t + 0.3);

    // Crunch: ruido filtrado con ataque rápido
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.2, 0.15);
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(800, t);
    nFilter.frequency.exponentialRampToValueAtTime(200, t + 0.15);
    nFilter.Q.value = 2;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.4, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);

    // Resonancia metálica breve (brillo del impacto)
    const osc2 = this.ctx.createOscillator();
    const gain2 = this.ctx.createGain();
    osc2.type = 'square';
    osc2.frequency.setValueAtTime(300, t);
    osc2.frequency.exponentialRampToValueAtTime(120, t + 0.1);
    const mFilter = this.ctx.createBiquadFilter();
    mFilter.type = 'lowpass';
    mFilter.frequency.value = 800;
    gain2.gain.setValueAtTime(0.12, t);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc2.connect(mFilter);
    mFilter.connect(gain2);
    gain2.connect(this.masterGain);
    osc2.start(t);
    osc2.stop(t + 0.12);
  }

  /**
   * Deslizamiento ascendente - robar carta
   * Mejorado: sweep de ruido tipo "papel" + tono con vibrato sutil
   */
  private playCardDraw(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Tono principal con vibrato sutil
    const osc = this.ctx.createOscillator();
    const vibrato = this.ctx.createOscillator();
    const vibratoGain = this.ctx.createGain();
    vibrato.frequency.value = 6; // 6 Hz vibrato
    vibratoGain.gain.value = 8;  // ±8 Hz desviación
    vibrato.connect(vibratoGain);
    vibratoGain.connect(osc.frequency);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(400, t);
    osc.frequency.exponentialRampToValueAtTime(1600, t + 0.15);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2000, t);
    filter.frequency.exponentialRampToValueAtTime(5000, t + 0.12);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
    vibrato.start(t);
    vibrato.stop(t + 0.25);

    // Segundo armónico retrasado
    const osc2 = this.ctx.createOscillator();
    const gain2 = this.ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(800, t + 0.04);
    osc2.frequency.exponentialRampToValueAtTime(3200, t + 0.18);
    gain2.gain.setValueAtTime(0.06, t + 0.04);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc2.connect(gain2);
    gain2.connect(this.masterGain);
    osc2.start(t + 0.04);
    osc2.stop(t + 0.25);

    // "Swish" de ruido (roce de cartas)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.12, 0.3);
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'highpass';
    nFilter.frequency.setValueAtTime(3000, t);
    nFilter.frequency.exponentialRampToValueAtTime(8000, t + 0.08);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.08, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
  }

  /**
   * Acordes brillantes - carta especial (reverse/skip/wild)
   * Mejorado: arpegio con ataque más definido, shimmer con sweep, tail de campana
   */
  private playSpecialCard(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Arpegio ascendente C5-E5-G5-C6
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;

      const start = t + i * 0.07;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.35);
    });

    // Shimmer: sweep brillante que crece con el arpegio
    const shimmer = this.ctx.createOscillator();
    const shimmerGain = this.ctx.createGain();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(1500, t);
    shimmer.frequency.exponentialRampToValueAtTime(5000, t + 0.35);
    shimmerGain.gain.setValueAtTime(0.03, t);
    shimmerGain.gain.linearRampToValueAtTime(0.06, t + 0.2);
    shimmerGain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(this.masterGain);
    shimmer.start(t);
    shimmer.stop(t + 0.5);

    // Tail: resonancia de campana en la nota final
    const bell = this.ctx.createOscillator();
    const bellGain = this.ctx.createGain();
    bell.type = 'sine';
    bell.frequency.value = 2093; // C7
    const bellStart = t + 0.28;
    bellGain.gain.setValueAtTime(0, bellStart);
    bellGain.gain.linearRampToValueAtTime(0.08, bellStart + 0.01);
    bellGain.gain.exponentialRampToValueAtTime(0.001, bellStart + 0.4);
    bell.connect(bellGain);
    bellGain.connect(this.masterGain);
    bell.start(bellStart);
    bell.stop(bellStart + 0.4);
  }

  /**
   * Alarma dramática - rey capturado
   * Mejorado: impacto inicial explosivo + sirena descendente + retumbo prolongado
   */
  private playKingCapture(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Impacto inicial: golpe seco
    const impact = this.ctx.createOscillator();
    const impactGain = this.ctx.createGain();
    impact.type = 'sawtooth';
    impact.frequency.setValueAtTime(500, t);
    impact.frequency.exponentialRampToValueAtTime(30, t + 0.4);
    const iFilter = this.ctx.createBiquadFilter();
    iFilter.type = 'lowpass';
    iFilter.frequency.setValueAtTime(3000, t);
    iFilter.frequency.exponentialRampToValueAtTime(200, t + 0.3);
    impactGain.gain.setValueAtTime(0.5, t);
    impactGain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    impact.connect(iFilter);
    iFilter.connect(impactGain);
    impactGain.connect(this.masterGain);
    impact.start(t);
    impact.stop(t + 0.4);

    // Explosión de ruido
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.3, 0.1);
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'lowpass';
    nFilter.frequency.setValueAtTime(4000, t);
    nFilter.frequency.exponentialRampToValueAtTime(300, t + 0.25);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.5, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);

    // Sirena descendente (dos tonos)
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const start = t + 0.15 + i * 0.2;
      const startFreq = 350 - i * 60;
      osc.frequency.setValueAtTime(startFreq, start);
      osc.frequency.exponentialRampToValueAtTime(startFreq * 0.4, start + 0.2);

      const sFilter = this.ctx.createBiquadFilter();
      sFilter.type = 'lowpass';
      sFilter.frequency.value = 1200;

      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.25, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

      osc.connect(sFilter);
      sFilter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.22);
    }

    // Retumbo sub-grave prolongado
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(55, t);
    sub.frequency.exponentialRampToValueAtTime(30, t + 0.6);
    subGain.gain.setValueAtTime(0.3, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 0.6);
  }

  /**
   * Fanfarria de victoria - acorde mayor ascendente
   * Mejorado: más notas, armonía completa, sparkle final con armónicos múltiples
   */
  private playVictory(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Fanfarria: C5-E5-G5-C6-E6-G6
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;

      const start = t + i * 0.1;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.2, start + 0.025);
      gain.gain.setValueAtTime(0.2, start + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.7);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.7);
    });

    // Acorde sostenido: todas las notas juntas al final
    const sustainStart = t + 0.5;
    [523.25, 659.25, 783.99].forEach(freq => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, sustainStart);
      gain.gain.linearRampToValueAtTime(0.08, sustainStart + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, sustainStart + 0.8);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(sustainStart);
      osc.stop(sustainStart + 0.8);
    });

    // Sparkle: dos armónicos altos con sweep
    [3000, 4500].forEach((freq, i) => {
      const sparkle = this.ctx!.createOscillator();
      const sparkleGain = this.ctx!.createGain();
      sparkle.type = 'sine';
      sparkle.frequency.setValueAtTime(freq, t + 0.6);
      sparkle.frequency.exponentialRampToValueAtTime(freq * 1.3, t + 0.9);
      const s = t + 0.6 + i * 0.03;
      sparkleGain.gain.setValueAtTime(0, s);
      sparkleGain.gain.linearRampToValueAtTime(0.05, s + 0.01);
      sparkleGain.gain.exponentialRampToValueAtTime(0.001, s + 0.3);
      sparkle.connect(sparkleGain);
      sparkleGain.connect(this.masterGain!);
      sparkle.start(s);
      sparkle.stop(s + 0.3);
    });
  }

  /**
   * Sonido descendente - derrota
   * Mejorado: notas con más cuerpo (doble oscilador), vibrato triste, retumbo final
   */
  private playDefeat(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Notas descendentes menores (A4-G4-F4-D4-C4)
    const notes = [440, 392, 349.23, 293.66, 261.63];
    notes.forEach((freq, i) => {
      const start = t + i * 0.22;

      // Oscilador principal (triangle con calidez)
      const osc1 = this.ctx!.createOscillator();
      const gain1 = this.ctx!.createGain();
      osc1.type = 'triangle';
      osc1.frequency.value = freq;
      // Ligeramente descendente cada nota (efecto triste)
      osc1.frequency.setValueAtTime(freq, start);
      osc1.frequency.linearRampToValueAtTime(freq * 0.98, start + 0.3);

      gain1.gain.setValueAtTime(0, start);
      gain1.gain.linearRampToValueAtTime(0.2, start + 0.015);
      gain1.gain.exponentialRampToValueAtTime(0.001, start + 0.35);

      osc1.connect(gain1);
      gain1.connect(this.masterGain!);
      osc1.start(start);
      osc1.stop(start + 0.35);

      // Segunda capa: octava abajo sutil (gravedad)
      const osc2 = this.ctx!.createOscillator();
      const gain2 = this.ctx!.createGain();
      osc2.type = 'sine';
      osc2.frequency.value = freq * 0.5;
      gain2.gain.setValueAtTime(0, start);
      gain2.gain.linearRampToValueAtTime(0.08, start + 0.02);
      gain2.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
      osc2.connect(gain2);
      gain2.connect(this.masterGain!);
      osc2.start(start);
      osc2.stop(start + 0.4);
    });

    // Retumbo final grave
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(80, t + 0.9);
    sub.frequency.exponentialRampToValueAtTime(40, t + 1.3);
    subGain.gain.setValueAtTime(0, t + 0.9);
    subGain.gain.linearRampToValueAtTime(0.15, t + 0.95);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(t + 0.9);
    sub.stop(t + 1.3);
  }

  /**
   * Click UI suave
   * Mejorado: dos tonos + micro-ruido para textura táctil
   */
  private playButtonClick(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Tono principal: click limpio
    const osc1 = this.ctx.createOscillator();
    const gain1 = this.ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(1400, t);
    osc1.frequency.exponentialRampToValueAtTime(900, t + 0.03);
    gain1.gain.setValueAtTime(0.18, t);
    gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc1.connect(gain1);
    gain1.connect(this.masterGain);
    osc1.start(t);
    osc1.stop(t + 0.05);

    // Segundo tono: armónico breve
    const osc2 = this.ctx.createOscillator();
    const gain2 = this.ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(2800, t);
    osc2.frequency.exponentialRampToValueAtTime(1400, t + 0.02);
    gain2.gain.setValueAtTime(0.06, t);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
    osc2.connect(gain2);
    gain2.connect(this.masterGain);
    osc2.start(t);
    osc2.stop(t + 0.025);

    // Micro-ruido táctil
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.03, 0.5);
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'highpass';
    nFilter.frequency.value = 5000;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.08, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
  }

  /**
   * Doble beep de confirmación - copiar código
   * Mejorado: beeps más limpios con armónico sutil y micro-pausa
   */
  private playCopyCode(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    [880, 1320].forEach((freq, i) => {
      const start = t + i * 0.09;

      // Tono principal
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.07);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.07);

      // Armónico sutil
      const osc2 = this.ctx!.createOscillator();
      const gain2 = this.ctx!.createGain();
      osc2.type = 'sine';
      osc2.frequency.value = freq * 2;
      gain2.gain.setValueAtTime(0, start);
      gain2.gain.linearRampToValueAtTime(0.04, start + 0.005);
      gain2.gain.exponentialRampToValueAtTime(0.001, start + 0.05);
      osc2.connect(gain2);
      gain2.connect(this.masterGain!);
      osc2.start(start);
      osc2.stop(start + 0.05);
    });
  }

  /**
   * Notificación amigable - oponente se unió
   * Mejorado: notas con ataque suave, armónicos cálidos, eco final
   */
  private playOpponentJoined(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Tres notas ascendentes cálidas (E5-G5-C6)
    const notes = [659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = t + i * 0.1;

      // Capa principal: sine cálido
      const osc1 = this.ctx!.createOscillator();
      const gain1 = this.ctx!.createGain();
      osc1.type = 'sine';
      osc1.frequency.value = freq;
      gain1.gain.setValueAtTime(0, start);
      gain1.gain.linearRampToValueAtTime(0.2, start + 0.015);
      gain1.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc1.connect(gain1);
      gain1.connect(this.masterGain!);
      osc1.start(start);
      osc1.stop(start + 0.3);

      // Tercera arriba (calidez armónica)
      const osc2 = this.ctx!.createOscillator();
      const gain2 = this.ctx!.createGain();
      osc2.type = 'sine';
      osc2.frequency.value = freq * 1.5; // quinta justa arriba
      gain2.gain.setValueAtTime(0, start);
      gain2.gain.linearRampToValueAtTime(0.04, start + 0.01);
      gain2.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
      osc2.connect(gain2);
      gain2.connect(this.masterGain!);
      osc2.start(start);
      osc2.stop(start + 0.2);
    });

    // Eco final suave (repetición de la última nota)
    const echoStart = t + 0.35;
    const echo = this.ctx.createOscillator();
    const echoGain = this.ctx.createGain();
    echo.type = 'sine';
    echo.frequency.value = 1046.5;
    echoGain.gain.setValueAtTime(0, echoStart);
    echoGain.gain.linearRampToValueAtTime(0.06, echoStart + 0.01);
    echoGain.gain.exponentialRampToValueAtTime(0.001, echoStart + 0.25);
    echo.connect(echoGain);
    echoGain.connect(this.masterGain);
    echo.start(echoStart);
    echo.stop(echoStart + 0.25);
  }

  /**
   * Tono de alerta - jaque
   * Mejorado: pulsos más urgentes con barrido de frecuencia y sub-tono
   */
  private playCheck(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Tres pulsos de alerta (más urgente que dos)
    for (let i = 0; i < 3; i++) {
      const start = t + i * 0.12;

      // Tono principal con barrido ascendente
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      // Cada pulso sube ligeramente en frecuencia (tensión creciente)
      osc.frequency.setValueAtTime(880 + i * 80, start);
      osc.frequency.exponentialRampToValueAtTime(520, start + 0.08);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2500, start);
      filter.frequency.exponentialRampToValueAtTime(800, start + 0.08);

      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.1, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.1);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.1);

      // Sub-tono: peso en cada pulso
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.value = 220;
      subGain.gain.setValueAtTime(0, start);
      subGain.gain.linearRampToValueAtTime(0.08, start + 0.005);
      subGain.gain.exponentialRampToValueAtTime(0.001, start + 0.08);
      sub.connect(subGain);
      subGain.connect(this.masterGain);
      sub.start(start);
      sub.stop(start + 0.08);
    }
  }

  // ==========================================
  // SONIDOS NUEVOS (FASE 6)
  // ==========================================

  /**
   * Wild dibujado - el jugador saca un Wild del mazo
   * Sonido místico: shimmer descendente + campana etérea
   */
  private playWildDraw(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Shimmer descendente (sensación de "descubrimiento mágico")
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2400, t);
    osc.frequency.exponentialRampToValueAtTime(800, t + 0.3);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.12, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.35);

    // Campana etérea en dos armónicos
    [1200, 1800].forEach((freq, i) => {
      const bell = this.ctx!.createOscillator();
      const bellGain = this.ctx!.createGain();
      bell.type = 'sine';
      bell.frequency.value = freq;
      const s = t + 0.08 + i * 0.04;
      bellGain.gain.setValueAtTime(0, s);
      bellGain.gain.linearRampToValueAtTime(0.06, s + 0.008);
      bellGain.gain.exponentialRampToValueAtTime(0.001, s + 0.3);
      bell.connect(bellGain);
      bellGain.connect(this.masterGain!);
      bell.start(s);
      bell.stop(s + 0.3);
    });

    // Micro-ruido brillante (polvo de estrellas)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.15, 0.3);
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'highpass';
    nFilter.frequency.setValueAtTime(5000, t);
    nFilter.frequency.exponentialRampToValueAtTime(10000, t + 0.1);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.04, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
  }

  /**
   * Wild aplicado - el jugador usa el Wild para rescatar al rey
   * Sonido poderoso: explosión ascendente + acorde mayor triunfal
   */
  private playWildApply(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Explosión ascendente rápida
    const sweep = this.ctx.createOscillator();
    const sweepGain = this.ctx.createGain();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(100, t);
    sweep.frequency.exponentialRampToValueAtTime(2000, t + 0.15);
    const sFilter = this.ctx.createBiquadFilter();
    sFilter.type = 'lowpass';
    sFilter.frequency.setValueAtTime(3000, t);
    sFilter.frequency.exponentialRampToValueAtTime(8000, t + 0.15);
    sweepGain.gain.setValueAtTime(0.2, t);
    sweepGain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    sweep.connect(sFilter);
    sFilter.connect(sweepGain);
    sweepGain.connect(this.masterGain);
    sweep.start(t);
    sweep.stop(t + 0.2);

    // Acorde triunfal C-E-G
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const s = t + 0.1 + i * 0.05;
      gain.gain.setValueAtTime(0, s);
      gain.gain.linearRampToValueAtTime(0.18, s + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, s + 0.5);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(s);
      osc.stop(s + 0.5);
    });

    // Impacto sub-grave
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(60, t);
    sub.frequency.exponentialRampToValueAtTime(40, t + 0.3);
    subGain.gain.setValueAtTime(0.3, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 0.3);
  }

  /**
   * Wild aparece en el mazo (notificación sutil)
   * Sonido suave: ping cristalino con eco
   */
  private playWildDeck(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Ping cristalino
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1600, t);
    osc.frequency.exponentialRampToValueAtTime(1200, t + 0.15);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.1, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.2);

    // Eco suave
    const echo = this.ctx.createOscillator();
    const echoGain = this.ctx.createGain();
    echo.type = 'sine';
    echo.frequency.value = 2400;
    const s = t + 0.12;
    echoGain.gain.setValueAtTime(0, s);
    echoGain.gain.linearRampToValueAtTime(0.04, s + 0.008);
    echoGain.gain.exponentialRampToValueAtTime(0.001, s + 0.15);
    echo.connect(echoGain);
    echoGain.connect(this.masterGain);
    echo.start(s);
    echo.stop(s + 0.15);
  }

  /**
   * Tablas / empate
   * Sonido neutro: dos tonos paralelos que convergen en unísono
   */
  private playDraw(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Dos tonos que convergen
    const osc1 = this.ctx.createOscillator();
    const gain1 = this.ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(440, t); // A4
    osc1.frequency.linearRampToValueAtTime(392, t + 0.4); // G4
    gain1.gain.setValueAtTime(0, t);
    gain1.gain.linearRampToValueAtTime(0.15, t + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc1.connect(gain1);
    gain1.connect(this.masterGain);
    osc1.start(t);
    osc1.stop(t + 0.5);

    const osc2 = this.ctx.createOscillator();
    const gain2 = this.ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(349.23, t); // F4
    osc2.frequency.linearRampToValueAtTime(392, t + 0.4); // G4 (convergen)
    gain2.gain.setValueAtTime(0, t);
    gain2.gain.linearRampToValueAtTime(0.15, t + 0.02);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc2.connect(gain2);
    gain2.connect(this.masterGain);
    osc2.start(t);
    osc2.stop(t + 0.5);

    // Resolución unísono suave
    const unify = this.ctx.createOscillator();
    const unifyGain = this.ctx.createGain();
    unify.type = 'sine';
    unify.frequency.value = 392; // G4
    const s = t + 0.35;
    unifyGain.gain.setValueAtTime(0, s);
    unifyGain.gain.linearRampToValueAtTime(0.12, s + 0.015);
    unifyGain.gain.exponentialRampToValueAtTime(0.001, s + 0.3);
    unify.connect(unifyGain);
    unifyGain.connect(this.masterGain);
    unify.start(s);
    unify.stop(s + 0.3);
  }

  /**
   * Advertencia de temporizador (poco tiempo restante)
   * Pulsos rápidos y agudos tipo "tic-tac" urgente
   */
  private playTimerWarning(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Cuatro pulsos rápidos ascendentes
    for (let i = 0; i < 4; i++) {
      const start = t + i * 0.08;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1000 + i * 100, start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.06);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.06);
    }
  }

  /**
   * Bloqueo - movimiento inválido
   * Buzz seco y grave: tono disonante corto
   */
  private playBlock(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Buzz grave disonante
    const osc1 = this.ctx.createOscillator();
    const gain1 = this.ctx.createGain();
    osc1.type = 'square';
    osc1.frequency.setValueAtTime(180, t);
    osc1.frequency.exponentialRampToValueAtTime(120, t + 0.12);
    const filter1 = this.ctx.createBiquadFilter();
    filter1.type = 'lowpass';
    filter1.frequency.value = 600;
    gain1.gain.setValueAtTime(0.2, t);
    gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc1.connect(filter1);
    filter1.connect(gain1);
    gain1.connect(this.masterGain);
    osc1.start(t);
    osc1.stop(t + 0.15);

    // Segundo tono disonante (tritono)
    const osc2 = this.ctx.createOscillator();
    const gain2 = this.ctx.createGain();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(254, t); // ~tritono con 180
    osc2.frequency.exponentialRampToValueAtTime(170, t + 0.1);
    const filter2 = this.ctx.createBiquadFilter();
    filter2.type = 'lowpass';
    filter2.frequency.value = 500;
    gain2.gain.setValueAtTime(0.1, t);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc2.connect(filter2);
    filter2.connect(gain2);
    gain2.connect(this.masterGain);
    osc2.start(t);
    osc2.stop(t + 0.12);
  }

  // ==========================================
  // CONTROLES
  // ==========================================

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain) {
      this.masterGain.gain.value = this.volume;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }
}

// Singleton
export const soundManager = new SoundManager();
