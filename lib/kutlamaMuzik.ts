/**
 * Ayın elemanı kutlama müziği — dosya yok, telefonda Web Audio ile çalınır (~9,5 sn).
 * Davul gürlemesi → büyük vuruş (fotoğraf iniyor, 1,05 sn) → trompet marşı (C–F–G–C) → final zil.
 * Tarayıcılar sesi dokunuşsuz başlatmaya izin vermeyebilir: baslat() false dönerse dokunuşla tekrar çağır.
 */

type Ses = { baslat: () => Promise<boolean>; durdur: () => void; sessiz: (k: boolean) => void };

const NOTA: Record<string, number> = {
  C2: 65.41, F2: 87.31, G2: 98.0, C3: 130.81, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, C6: 1046.5,
};

export function kutlamaMuzigi(tur: "eleman" | "prenses" = "eleman"): Ses {
  let ctx: AudioContext | null = null;
  let ana: GainNode | null = null;
  let calindi = false;

  function kur() {
    if (ctx) return ctx;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    const sikistir = ctx.createDynamicsCompressor();
    sikistir.threshold.value = -14;
    sikistir.ratio.value = 4;
    ana = ctx.createGain();
    ana.gain.value = 0.55;
    // Salon yankısı: üretilmiş gürültü dürtüsü
    const yanki = ctx.createConvolver();
    const uz = Math.floor(ctx.sampleRate * 1.8);
    const ir = ctx.createBuffer(2, uz, ctx.sampleRate);
    for (let k = 0; k < 2; k++) {
      const d = ir.getChannelData(k);
      for (let i = 0; i < uz; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / uz, 2.6);
    }
    yanki.buffer = ir;
    const yankiSes = ctx.createGain();
    yankiSes.gain.value = 0.22;
    ana.connect(sikistir);
    ana.connect(yanki);
    yanki.connect(yankiSes);
    yankiSes.connect(sikistir);
    sikistir.connect(ctx.destination);
    return ctx;
  }

  function gurultu(c: AudioContext, sure: number) {
    const b = c.createBuffer(1, Math.floor(c.sampleRate * sure), c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource();
    s.buffer = b;
    return s;
  }

  function cal(c: AudioContext, t0: number) {
    const cikis = ana as GainNode;

    const trompet = (frek: number, t: number, sure: number, ses = 0.16, parlak = 3200) => {
      const g = c.createGain();
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(600, t);
      f.frequency.linearRampToValueAtTime(parlak, t + 0.06);
      f.frequency.exponentialRampToValueAtTime(parlak * 0.45, t + sure);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(ses, t + 0.03);
      g.gain.setValueAtTime(ses * 0.85, t + Math.max(0.05, sure - 0.08));
      g.gain.exponentialRampToValueAtTime(0.0001, t + sure + 0.12);
      f.connect(g);
      g.connect(cikis);
      for (const ayar of [-7, 7]) {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = frek;
        o.detune.value = ayar;
        // hafif vibrato
        const lfo = c.createOscillator();
        const lg = c.createGain();
        lfo.frequency.value = 5.5;
        lg.gain.value = sure > 0.5 ? 6 : 0;
        lfo.connect(lg);
        lg.connect(o.detune);
        o.connect(f);
        o.start(t);
        lfo.start(t);
        o.stop(t + sure + 0.2);
        lfo.stop(t + sure + 0.2);
      }
    };

    const akor = (notalar: string[], t: number, sure: number) => notalar.forEach((n) => trompet(NOTA[n], t, sure, 0.07, 1800));

    const bas = (frek: number, t: number, sure: number) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "triangle";
      o.frequency.value = frek;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
      o.connect(g);
      g.connect(cikis);
      o.start(t);
      o.stop(t + sure + 0.05);
    };

    const kick = (t: number, ses = 0.9) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.setValueAtTime(160, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      g.gain.setValueAtTime(ses, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g);
      g.connect(cikis);
      o.start(t);
      o.stop(t + 0.35);
    };

    const trampet = (t: number, ses = 0.35, sure = 0.16) => {
      const n = gurultu(c, sure + 0.05);
      const f = c.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 1900;
      f.Q.value = 0.8;
      const g = c.createGain();
      g.gain.setValueAtTime(ses, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
      n.connect(f);
      f.connect(g);
      g.connect(cikis);
      n.start(t);
    };

    const zil = (t: number, ses = 0.32, sure = 2.4) => {
      const n = gurultu(c, sure + 0.1);
      const f = c.createBiquadFilter();
      f.type = "highpass";
      f.frequency.value = 5200;
      const g = c.createGain();
      g.gain.setValueAtTime(ses, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
      n.connect(f);
      f.connect(g);
      g.connect(cikis);
      n.start(t);
    };

    // 1) Davul gürlemesi (0 → 1,0 sn, giderek yükselir)
    for (let i = 0; i < 22; i++) trampet(t0 + i * 0.045, 0.06 + (i / 22) * 0.28, 0.07);

    // 2) Büyük vuruş: fotoğraf iner
    const T = t0 + 1.05;
    kick(T, 1);
    zil(T, 0.38, 2.6);
    const vurus = 0.45; // ~133 bpm

    // 3) Marş: her ölçü 4 vuruş
    const olculer: { akor: string[]; kok: number; melodi: [string, number][] }[] = [
      { akor: ["C4", "E4", "G4"], kok: NOTA.C2, melodi: [["C5", 1], ["E5", 1], ["G5", 2]] },
      { akor: ["F3", "A3", "C4", "F4"], kok: NOTA.F2, melodi: [["A5", 1], ["G5", 1], ["F5", 1], ["E5", 1]] },
      { akor: ["G3", "B3", "D4", "G4"], kok: NOTA.G2, melodi: [["D5", 1], ["E5", 1], ["F5", 1], ["D5", 1]] },
    ];
    olculer.forEach((o, i) => {
      const bas_ = T + i * 4 * vurus;
      akor(o.akor, bas_, 4 * vurus - 0.05);
      let t = bas_;
      for (const [n, v] of o.melodi) {
        trompet(NOTA[n], t, v * vurus - 0.06);
        t += v * vurus;
      }
      for (let v = 0; v < 4; v++) {
        kick(bas_ + v * vurus, v === 0 ? 0.95 : 0.7);
        if (v % 2 === 1) trampet(bas_ + v * vurus, 0.32);
      }
      for (let s = 0; s < 8; s++) bas(o.kok * (s % 2 ? 2 : 1), bas_ + s * (vurus / 2), vurus / 2 - 0.02);
    });

    // 4) Final: hızlı üçleme + uzun C majör + zil
    const F = T + 12 * vurus;
    const uclu = vurus / 3;
    trompet(NOTA.G4, F, uclu - 0.03);
    trompet(NOTA.G4, F + uclu, uclu - 0.03);
    trompet(NOTA.G4, F + 2 * uclu, uclu - 0.03);
    trampet(F, 0.25, 0.08);
    trampet(F + uclu, 0.3, 0.08);
    trampet(F + 2 * uclu, 0.35, 0.08);
    const S = F + vurus;
    trompet(NOTA.C6, S, 2.2, 0.15);
    akor(["C4", "E4", "G4", "C5"], S, 2.3);
    bas(NOTA.C2, S, 2.4);
    bas(NOTA.C3, S, 2.2);
    kick(S, 1);
    zil(S, 0.42, 3);
  }

  /** Ayın prensesi: komik kaydıraklı düdük + "boing", ardından müzik kutusu valsi (~9 sn). */
  function prensesCal(c: AudioContext, t0: number) {
    const cikis = ana as GainNode;
    const zilcik = (frek: number, t: number, ses = 0.18, sure = 1.3) => {
      for (const [kat, oranSes] of [[1, 1], [2.01, 0.35], [4.2, 0.12]] as const) {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = "sine";
        o.frequency.value = frek * kat;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(ses * oranSes, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + sure / kat);
        o.connect(g);
        g.connect(cikis);
        o.start(t);
        o.stop(t + sure + 0.05);
      }
    };
    const pizz = (frek: number, t: number, ses = 0.16) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "triangle";
      o.frequency.value = frek;
      g.gain.setValueAtTime(ses, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g);
      g.connect(cikis);
      o.start(t);
      o.stop(t + 0.3);
    };
    const kaydir = (bas: number, son: number, t: number, sure: number, ses = 0.16) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(bas, t);
      o.frequency.exponentialRampToValueAtTime(son, t + sure);
      const lfo = c.createOscillator();
      const lg = c.createGain();
      lfo.frequency.value = 7;
      lg.gain.value = 25;
      lfo.connect(lg);
      lg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(ses, t + 0.04);
      g.gain.setValueAtTime(ses, t + sure - 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sure + 0.05);
      o.connect(g);
      g.connect(cikis);
      o.start(t);
      lfo.start(t);
      o.stop(t + sure + 0.1);
      lfo.stop(t + sure + 0.1);
    };
    const boing = (t: number) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(420, t + 0.08);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.45);
      const lfo = c.createOscillator();
      const lg = c.createGain();
      lfo.frequency.value = 16;
      lg.gain.value = 40;
      lfo.connect(lg);
      lg.connect(o.frequency);
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      o.connect(g);
      g.connect(cikis);
      o.start(t);
      lfo.start(t);
      o.stop(t + 0.6);
      lfo.stop(t + 0.6);
    };

    // Giriş: yukarı kayan düdük + boing (fotoğraf iner)
    kaydir(350, 1500, t0, 0.8);
    boing(t0 + 0.95);
    zilcik(NOTA.C6, t0 + 0.95, 0.12, 1.5);

    // Müzik kutusu valsi (3/4), F majör
    const v = 0.3;
    const T = t0 + 1.4;
    const FS = { Bb5: 932.33, F6: 1396.91, E6: 1318.51, D6: 1174.66, G5: NOTA.G5, A5: NOTA.A5, F5: NOTA.F5, C6: NOTA.C6, E5: NOTA.E5 };
    const melodi: [number, number][] = [
      [FS.C6, 1], [FS.A5, 1], [FS.F5, 1],
      [FS.A5, 1], [FS.C6, 1], [FS.F6, 1],
      [FS.E6, 1], [FS.D6, 1], [FS.C6, 1],
      [FS.Bb5, 1], [FS.A5, 1], [FS.G5, 1],
      [FS.A5, 1], [FS.C6, 1], [FS.A5, 1],
      [FS.G5, 1], [FS.E5, 1], [FS.G5, 1],
      [FS.F5, 3],
    ];
    const kokler = [NOTA.F3, NOTA.F3, NOTA.C3 * 2 * 0.75, NOTA.G3 * 0.6, NOTA.F3, NOTA.C3 * 2 * 0.75, NOTA.F3];
    let t = T;
    melodi.forEach(([f, d]) => {
      zilcik(f, t, 0.17, d * v * 3);
      t += d * v;
    });
    for (let o = 0; o < 7; o++) {
      const b = T + o * 3 * v;
      pizz(kokler[o] / 2, b, 0.2);
      pizz(kokler[o], b + v, 0.09);
      pizz(kokler[o] * 1.25, b + 2 * v, 0.09);
    }
    // Final: parıltı arpeji + son boing
    const S = T + 7 * 3 * v;
    [NOTA.F5, NOTA.A5, NOTA.C6, FS.F6].forEach((f, i) => zilcik(f, S + i * 0.07, 0.13, 1.8));
    boing(S + 0.5);
  }

  return {
    async baslat() {
      if (calindi) return true;
      try {
        const c = kur();
        if (c.state !== "running") {
          // Dokunuşsuz resume bazı tarayıcılarda hiç bitmez: kısa süre bekle
          await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 250))]);
        }
        if (c.state !== "running") return false;
        calindi = true;
        if (tur === "prenses") prensesCal(c, c.currentTime + 0.05);
        else cal(c, c.currentTime + 0.05);
        return true;
      } catch {
        return false;
      }
    },
    durdur() {
      const c = ctx;
      if (!c) return;
      try {
        ana?.gain.setTargetAtTime(0, c.currentTime, 0.15);
      } catch {
        /* yok say */
      }
      setTimeout(() => void c.close().catch(() => {}), 600);
      ctx = null;
    },
    sessiz(k) {
      if (ctx && ana) ana.gain.setTargetAtTime(k ? 0 : 0.55, ctx.currentTime, 0.05);
    },
  };
}
