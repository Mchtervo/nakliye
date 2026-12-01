"use client";

import { AnimatePresence, m, useAnimationControls } from "motion/react";
import { useState, type ReactNode } from "react";
import SoforAvatar from "@/components/arac/SoforAvatar";
import { cezaCarkiCevir } from "@/app/eglence-actions";
import type { Maske, TirEglence } from "@/lib/eglence";

/* ---------------- Fotoğraf süsleri ---------------- */

function KaplumbagaKabugu() {
  return (
    <svg viewBox="0 0 80 60" className="pointer-events-none absolute -bottom-3 left-1/2 w-[64px] -translate-x-1/2" aria-hidden>
      <path d="M6 52 Q8 10 40 8 Q72 10 74 52 Z" fill="#15803d" stroke="#14532d" strokeWidth="3" />
      <path d="M40 8 L40 52 M14 36 L66 36 M22 20 L58 20" stroke="#86efac" strokeWidth="2.5" opacity="0.8" />
      <path d="M28 22 L40 14 L52 22 L52 34 L40 40 L28 34 Z" fill="#22c55e" stroke="#14532d" strokeWidth="2" />
    </svg>
  );
}

function MazotHortumu() {
  return (
    <svg viewBox="0 0 60 60" className="pointer-events-none absolute -right-6 top-1 w-[38px]" aria-hidden>
      <path d="M8 50 Q2 30 18 22 Q30 16 34 10" fill="none" stroke="#111827" strokeWidth="5" strokeLinecap="round" />
      <path d="M30 4 h18 v10 h-8 l-4 8 h-6 Z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="2" />
      <rect x="44" y="6" width="12" height="4" rx="1" fill="#6b7280" />
    </svg>
  );
}

function Fes() {
  return (
    <svg viewBox="0 0 40 34" className="w-[26px]" aria-hidden>
      <path d="M8 32 L11 6 Q20 2 29 6 L32 32 Z" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="2" />
      <path d="M20 4 Q30 8 31 22" fill="none" stroke="#111827" strokeWidth="2" />
      <circle cx="31" cy="23" r="2.5" fill="#111827" />
    </svg>
  );
}

/** Profil fotoğrafının üstüne eğlence süsleri (kabuk, hortum, uyku, dönemsel şapka). */
export function EglenceSusleri({ t, maske, children }: { t?: TirEglence; maske: Maske; children: ReactNode }) {
  if (!t && !maske) return <>{children}</>;
  return (
    <span className="relative inline-flex shrink-0">
      {t?.kaplumbaga && <KaplumbagaKabugu />}
      <span className="relative">{children}</span>
      {t?.canavar && <MazotHortumu />}
      {t?.uyuyor && (
        <span aria-hidden className="pointer-events-none absolute -right-2 -top-4">
          {[0, 1, 2].map((i) => (
            <m.span
              key={i}
              className="absolute text-[11px] font-black text-[#6366f1]"
              initial={{ opacity: 0, x: 0, y: 0 }}
              animate={{ opacity: [0, 1, 0], x: [0, 6 + i * 3], y: [0, -14 - i * 4] }}
              transition={{ duration: 2.2, delay: i * 0.7, repeat: Infinity }}
            >
              z
            </m.span>
          ))}
        </span>
      )}
      {maske && (
        <m.span aria-hidden className="pointer-events-none absolute -top-4 left-1/2 -ml-[13px]" animate={{ rotate: [-6, 6, -6] }} transition={{ duration: 2.4, repeat: Infinity }}>
          {maske === "noel" ? <span className="text-[22px]">🎅</span> : maske === "bayram" ? <Fes /> : <span className="text-[18px]">🇹🇷</span>}
        </m.span>
      )}
    </span>
  );
}

/** Kart içi rozetler + yürüyen kaplumbağa + dinlenme yazısı. */
export function EglenceRozetleri({ t }: { t?: TirEglence }) {
  if (!t) return null;
  return (
    <>
      {t.kaplumbaga && (
        <span className="mt-0.5 mr-1 inline-flex items-center gap-1 rounded-full bg-[#dcfce7] px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wide text-[#166534]">
          🐢 Ayın kaplumbağası
        </span>
      )}
      {t.canavar && (
        <m.span
          className="mt-0.5 mr-1 inline-flex items-center gap-1 rounded-full bg-[#fee2e2] px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wide text-[#991b1b]"
          animate={{ x: [0, -1.5, 1.5, 0] }}
          transition={{ duration: 0.4, repeat: Infinity, repeatDelay: 2 }}
        >
          🐉 Mazot canavarı ⛽
        </m.span>
      )}
      {t.uyuyor && (
        <span className="mt-0.5 mr-1 inline-flex items-center gap-1 rounded-full bg-[#e0e7ff] px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wide text-[#3730a3]">
          🛋️ Dinlenme modunda 😴
        </span>
      )}
    </>
  );
}

export function YuruyenKaplumbaga() {
  return (
    <span className="pointer-events-none relative mt-1 block h-5 overflow-hidden" aria-hidden>
      <m.span className="absolute top-0 text-[16px]" style={{ scaleX: -1 }} initial={{ left: "-8%" }} animate={{ left: "104%" }} transition={{ duration: 40, repeat: Infinity, ease: "linear" }}>
        🐢
      </m.span>
    </span>
  );
}

/* ---------------- Canlı yarış pisti ---------------- */

export type YarisTir = { id: number; ad: string; foto: string | null; kar: number };

export function YarisPisti({ tirlar }: { tirlar: YarisTir[] }) {
  const sirali = [...tirlar].sort((a, b) => b.kar - a.kar);
  if (sirali.length < 2) return null;
  const enCok = Math.max(1, ...sirali.map((t) => t.kar));
  const lider = sirali[0].id;
  const sonuncu = sirali[sirali.length - 1].id;
  const fark = Math.round((sirali[0].kar - sirali[1].kar) / 100);
  return (
    <section className="ana-bolum" aria-label="Canlı yarış">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="ana-baslik">🏁 Bu ayın yarışı</h2>
        <span className="text-[12px] font-bold text-[var(--a-ikincil)]">kâra göre, canlı</span>
      </div>
      <div className="mt-3 overflow-hidden rounded-[1.3rem] bg-[#1f2937] p-3 shadow-[var(--a-golge)]">
        {sirali.map((t, i) => {
          const oran = Math.max(0, t.kar) / enCok;
          return (
            <div key={t.id} className={`relative h-12 ${i > 0 ? "border-t border-dashed border-white/20" : ""}`}>
              {/* bitiş çizgisi */}
              <span aria-hidden className="absolute right-1 top-0 h-full w-2" style={{ background: "repeating-linear-gradient(0deg, #fff 0 4px, #111 4px 8px)" }} />
              <m.div className="absolute top-1/2 flex -translate-y-1/2 items-center" initial={{ left: "0%" }} animate={{ left: `${oran * 74}%` }} transition={{ duration: 1.6, delay: 0.2 + i * 0.15, ease: [0.32, 0.72, 0, 1] }}>
                {t.id === sonuncu && (
                  <m.span aria-hidden className="mr-1 text-[16px]" animate={{ x: [-4, 2, -4] }} transition={{ duration: 1.2, repeat: Infinity }}>
                    🐌
                  </m.span>
                )}
                {t.id === lider && (
                  <span aria-hidden className="relative mr-0.5 w-5">
                    {[0, 1, 2].map((d) => (
                      <m.span
                        key={d}
                        className="absolute -top-2 right-0 text-[12px]"
                        animate={{ x: [0, -18], opacity: [0.9, 0], scale: [0.6, 1.4] }}
                        transition={{ duration: 1, delay: d * 0.33, repeat: Infinity }}
                      >
                        💨
                      </m.span>
                    ))}
                  </span>
                )}
                <m.span className="text-[22px]" style={{ scaleX: -1 }} animate={{ y: [0, -1.5, 0] }} transition={{ duration: 0.35, repeat: Infinity }} aria-hidden>
                  🚛
                </m.span>
                <span className="ml-1 flex items-center gap-1 rounded-full bg-white/90 py-0.5 pl-0.5 pr-2 text-[11.5px] font-extrabold text-[#111827]">
                  <SoforAvatar foto={t.foto} ad={t.ad} boyut={20} halka={false} />
                  {t.ad.split(" ")[0]}
                </span>
              </m.div>
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 px-1 text-[12px] font-semibold text-[var(--a-ikincil)]">
        Önde <b>{sirali[0].ad.split(" ")[0]}</b>
        {fark > 0 ? ` · ${sirali[1].ad.split(" ")[0]} ₺${fark.toLocaleString("tr-TR")} geride` : ""} · sondakini salyangoz kovalıyor 🐌
      </p>
    </section>
  );
}

/* ---------------- Prensesin ceza çarkı ---------------- */

const DILIM_RENK = ["#ec4899", "#f59e0b", "#8b5cf6", "#10b981", "#ef4444", "#3b82f6", "#f97316", "#22c55e"];

function tik(c: AudioContext, t: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "square";
  o.frequency.value = 1400;
  g.gain.setValueAtTime(0.08, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  o.connect(g);
  g.connect(c.destination);
  o.start(t);
  o.stop(t + 0.04);
}

export function CezaCarki({ cark, cezalar }: { cark: { ayAdi: string; prensesAd: string; indeks: number | null }; cezalar: string[] }) {
  const kontrol = useAnimationControls();
  const [indeks, setIndeks] = useState<number | null>(cark.indeks);
  const [donuyor, setDonuyor] = useState(false);
  const [goster, setGoster] = useState(false);
  const [hata, setHata] = useState("");
  const n = cezalar.length;
  const dilim = 360 / n;

  async function cevir() {
    if (donuyor) return;
    setHata("");
    setGoster(false);
    // Ses dokunuşun içinde açılır
    let ctx: AudioContext | null = null;
    try {
      ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    } catch {
      ctx = null;
    }
    setDonuyor(true);
    const r = await cezaCarkiCevir();
    if ("hata" in r) {
      setHata(r.hata);
      setDonuyor(false);
      return;
    }
    const hedef = 360 * 7 + (360 - (r.indeks * dilim + dilim / 2));
    const sure = 5.5;
    if (ctx) {
      // yavaşlayan tık tık
      let t = 0;
      let ara = 0.04;
      while (t < sure - 0.2) {
        tik(ctx, ctx.currentTime + t);
        t += ara;
        ara *= 1.075;
      }
    }
    await kontrol.set({ rotate: 0 });
    await kontrol.start({ rotate: hedef, transition: { duration: sure, ease: [0.12, 0.8, 0.18, 1] } });
    setIndeks(r.indeks);
    setGoster(true);
    setDonuyor(false);
    try {
      navigator.vibrate?.([100, 60, 300]);
    } catch {
      /* yok */
    }
    setTimeout(() => void ctx?.close().catch(() => {}), 1500);
  }

  const gradyan = cezalar.map((_, i) => `${DILIM_RENK[i % DILIM_RENK.length]} ${i * dilim}deg ${(i + 1) * dilim}deg`).join(", ");

  return (
    <section className="ana-bolum" aria-label="Ceza çarkı">
      <div className="rounded-[1.3rem] p-4 text-white shadow-[var(--a-golge)]" style={{ background: "linear-gradient(135deg, #831843, #db2777 60%, #f472b6)" }}>
        <p className="text-[12px] font-bold uppercase tracking-wider text-[#fbcfe8]">🎡 Prensesin ceza çarkı · {cark.ayAdi}</p>
        <p className="mt-0.5 text-[15px] font-extrabold">
          {indeks === null ? `${cark.prensesAd} çarkı çevirsin, bakalım cezası ne olacak 😈` : `${cark.prensesAd}'in cezası belli oldu:`}
        </p>
        <div className="relative mx-auto mt-4 h-[230px] w-[230px]">
          {/* ok */}
          <span aria-hidden className="absolute left-1/2 top-[-6px] z-10 -translate-x-1/2 text-[26px] drop-shadow">
            🔻
          </span>
          <m.div animate={kontrol} className="relative h-full w-full rounded-full border-[6px] border-white shadow-xl" style={{ background: `conic-gradient(${gradyan})` }}>
            {cezalar.map((c, i) => (
              <span
                key={i}
                className="absolute left-1/2 top-1/2 origin-left text-[18px]"
                style={{ transform: `rotate(${i * dilim + dilim / 2 - 90}deg) translateX(68px) rotate(90deg)` }}
                aria-hidden
              >
                {[...c].filter((h) => /\p{Extended_Pictographic}/u.test(h))[0] ?? "❓"}
              </span>
            ))}
            <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[22px] shadow">👸</span>
          </m.div>
        </div>
        <AnimatePresence>
          {indeks !== null && (goster || !donuyor) && (
            <m.p
              key={indeks}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 300, damping: 14 }}
              className="mt-4 rounded-2xl bg-white px-3 py-2.5 text-center text-[16px] font-black text-[#9d174d]"
            >
              {cezalar[indeks]}
            </m.p>
          )}
        </AnimatePresence>
        {hata && <p className="mt-2 text-[13px] font-semibold">{hata}</p>}
        <button type="button" onClick={cevir} disabled={donuyor} className="mt-3 w-full rounded-full bg-white/20 py-2.5 text-[15px] font-extrabold backdrop-blur disabled:opacity-60">
          {donuyor ? "Dönüyor… 🎡" : indeks === null ? "🎡 Çarkı çevir!" : "🎡 Tekrar izle"}
        </button>
      </div>
    </section>
  );
}
