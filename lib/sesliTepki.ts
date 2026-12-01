/**
 * Sefer kaydedilince komik sesli tepki (yalnız tarayıcıda).
 * Kaydet dokunuşunun içinde çağrılmalı: telefonlar sesi ancak dokunuşla başlatır.
 */

const KAPALI_ANAHTAR = "sesli-tepki-kapali";

export function sesliTepkiAcikMi(): boolean {
  try {
    return localStorage.getItem(KAPALI_ANAHTAR) !== "1";
  } catch {
    return true;
  }
}

export function sesliTepkiAyarla(acik: boolean) {
  try {
    if (acik) localStorage.removeItem(KAPALI_ANAHTAR);
    else localStorage.setItem(KAPALI_ANAHTAR, "1");
  } catch {
    /* gizli sekme */
  }
}

let ctx: AudioContext | null = null;
function baglam(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
    }
    if (ctx.state !== "running") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function ton(c: AudioContext, tip: OscillatorType, frek: number, t: number, sure: number, ses: number, bitisFrek?: number, vibrato = 0) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = tip;
  o.frequency.setValueAtTime(frek, t);
  if (bitisFrek) o.frequency.exponentialRampToValueAtTime(bitisFrek, t + sure);
  if (vibrato) {
    const l = c.createOscillator();
    const lg = c.createGain();
    l.frequency.value = 6;
    lg.gain.value = vibrato;
    l.connect(lg);
    lg.connect(o.frequency);
    l.start(t);
    l.stop(t + sure + 0.05);
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(ses, t + 0.02);
  g.gain.setValueAtTime(ses, t + Math.max(0.03, sure - 0.06));
  g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 2400;
  o.connect(f);
  f.connect(g);
  g.connect(c.destination);
  o.start(t);
  o.stop(t + sure + 0.05);
}

/** Tır kornası: dıt — dııııt */
function korna(c: AudioContext) {
  const t = c.currentTime + 0.02;
  for (const [bas, sure] of [[t, 0.16], [t + 0.24, 0.75]] as const) {
    ton(c, "square", 311, bas, sure, 0.13);
    ton(c, "square", 392, bas, sure, 0.11);
    ton(c, "sawtooth", 155, bas, sure, 0.08);
  }
}

/** Kasa: ka-ching */
function kasa(c: AudioContext) {
  const t = c.currentTime + 0.02;
  ton(c, "square", 180, t, 0.07, 0.12, 90);
  for (const [f, g] of [[2093, 0.12], [2637, 0.14], [3136, 0.1]] as const) {
    const o = c.createOscillator();
    const gn = c.createGain();
    o.type = "sine";
    o.frequency.value = f;
    gn.gain.setValueAtTime(0.0001, t + g);
    gn.gain.exponentialRampToValueAtTime(0.16, t + g + 0.005);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + g + 0.9);
    o.connect(gn);
    gn.connect(c.destination);
    o.start(t + g);
    o.stop(t + g + 1);
  }
}

/** pıt + hüzünlü trombon (vııı vııı vııı vıııııı) */
function pitVeTrombon(c: AudioContext) {
  const t = c.currentTime + 0.02;
  ton(c, "sine", 700, t, 0.12, 0.25, 140);
  const notalar = [293.66, 277.18, 261.63, 246.94];
  notalar.forEach((f, i) => ton(c, "sawtooth", f, t + 0.35 + i * 0.42, i === 3 ? 1.1 : 0.38, 0.13, undefined, i === 3 ? 9 : 0));
}

const SOZ = {
  buyuk: ["Ooo, maşallah!", "Helal be, kral sefer!", "Vay vay vay, para yağıyor!", "Bu ne biçim sefer, maşallah!"],
  orta: ["Helal olsun!", "Güzel iş, devam!", "Ka-ching! Kasaya girdi.", "Aferin, yollar senin!"],
  kucuk: ["Eh, bu da bir şey…", "Mazot parası çıktı mı acaba?", "Olsun, damlaya damlaya göl olur.", "Bu seferle çay ısmarlarsın artık."],
};

function konus(metin: string) {
  try {
    const s = window.speechSynthesis;
    if (!s) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(metin);
    u.lang = "tr-TR";
    const tr = s.getVoices().find((v) => v.lang?.toLowerCase().startsWith("tr"));
    if (tr) u.voice = tr;
    u.rate = 1.02;
    u.pitch = 1.1;
    s.speak(u);
  } catch {
    /* ses motoru yok */
  }
}

/** Formdaki tutar yazısını TL'ye çevirir: "45.000" / "45.000,50" / "45000" */
export function tutarYazisiTL(yazi: string): number {
  const temiz = yazi.replace(/[^\d.,]/g, "").replace(/\./g, "").replace(",", ".");
  const n = Number(temiz);
  return Number.isFinite(n) ? n : 0;
}

export function seferTepkisi(tutarTL: number) {
  if (!sesliTepkiAcikMi() || tutarTL <= 0) return;
  const c = baglam();
  const sec = (l: string[]) => l[Math.floor(Math.random() * l.length)];
  if (tutarTL >= 40_000) {
    if (c) korna(c);
    konus(sec(SOZ.buyuk));
  } else if (tutarTL >= 15_000) {
    if (c) kasa(c);
    konus(sec(SOZ.orta));
  } else {
    if (c) pitVeTrombon(c);
    konus(sec(SOZ.kucuk));
  }
  try {
    navigator.vibrate?.(tutarTL >= 40_000 ? [120, 60, 300] : [60]);
  } catch {
    /* titreşim yok */
  }
}

/* ---------------- Şaka mesajları ---------------- */

const SAKA: Record<string, string[]> = {
  uyuyan: ["😴 {ad} uyandı! Günaydın şampiyon.", "🛋️ {ad} koltuktan kalktı, haberler doğru!", "⏰ {ad} sonunda alarmı duydu!"],
  prenses: ["👸 Prenses yola çıkmış, haberler doğru mu?", "💅 {ad} saraydan çıktı, yollar süslendi!", "👑 Prenses {ad} sefere çıktı, tacını unutmasın!"],
  eleman: ["💪 Helal be {ad}, yine mi sen!", "😎 {ad} durmuyor, rakipler ağlıyor!", "🏆 Ayın elemanı iş başında: {ad}!"],
  kaplumbaga: ["🐢 {ad} hızlandı mı ne? Biri haber versin!", "🐢 Kaplumbağa {ad} vites büyüttü!"],
  canavar: ["⛽ Mazot canavarı yine yolda, istasyonlar alarmda!", "🐉 {ad} yola çıktı, pompacılar sevinçli!"],
  normal: ["🚛 Yolun açık olsun {ad}!", "💸 Bereketli olsun {ad}!", "🛣️ {ad} yine yollarda, helal olsun!", "🙌 Kazasız belasız {ad}!"],
};

export function sakaMesaji(ad: string, unvanlar: string[]): string {
  const tur = ["uyuyan", "prenses", "eleman", "kaplumbaga", "canavar"].find((u) => unvanlar.includes(u)) ?? "normal";
  const l = SAKA[tur];
  return l[Math.floor(Math.random() * l.length)].replace(/\{ad\}/g, ad);
}

/** Sayfa değişse de kalan küçük balon (body'ye eklenir, 4,5 sn). */
export function sakaGoster(metinler: string[]) {
  if (metinler.length === 0) return;
  try {
    const kutu = document.createElement("div");
    kutu.setAttribute("role", "status");
    Object.assign(kutu.style, {
      position: "fixed",
      left: "50%",
      bottom: "calc(88px + env(safe-area-inset-bottom))",
      transform: "translateX(-50%)",
      zIndex: "300",
      maxWidth: "92vw",
      display: "flex",
      flexDirection: "column",
      gap: "6px",
      pointerEvents: "none",
    } as Partial<CSSStyleDeclaration>);
    for (const m of metinler) {
      const b = document.createElement("div");
      b.textContent = m;
      Object.assign(b.style, {
        background: "linear-gradient(120deg,#4f46e5,#7c3aed)",
        color: "#fff",
        fontWeight: "800",
        fontSize: "15px",
        padding: "10px 16px",
        borderRadius: "18px",
        boxShadow: "0 12px 30px -10px rgba(79,70,229,.7)",
        textAlign: "center",
      } as Partial<CSSStyleDeclaration>);
      kutu.appendChild(b);
    }
    document.body.appendChild(kutu);
    kutu.animate(
      [
        { opacity: 0, transform: "translateX(-50%) translateY(30px) scale(.8)" },
        { opacity: 1, transform: "translateX(-50%) translateY(0) scale(1.05)", offset: 0.08 },
        { opacity: 1, transform: "translateX(-50%) translateY(0) scale(1)", offset: 0.12 },
        { opacity: 1, transform: "translateX(-50%) translateY(0) scale(1)", offset: 0.88 },
        { opacity: 0, transform: "translateX(-50%) translateY(20px) scale(.9)" },
      ],
      { duration: 4500, easing: "ease-out" }
    ).onfinish = () => kutu.remove();
  } catch {
    /* yok say */
  }
}
