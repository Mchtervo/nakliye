"use client";

import { AnimatePresence, m } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import SoforAvatar from "@/components/arac/SoforAvatar";
import { useSayan } from "@/components/hareket/SayanSayi";
import { kutlamaMuzigi } from "@/lib/kutlamaMuzik";

export type AyinElemaniVeri = {
  ay: string;
  ayAdi: string;
  ad: string;
  plaka: string | null;
  foto: string | null;
  kar: number;
  ciro: number;
  sefer: number;
  rozet: boolean;
  ilkHafta: boolean;
  prenses: { ad: string; plaka: string | null; foto: string | null; kar: number; ciro: number; sefer: number } | null;
};

const GORULDU = "ayin-elemani-goruldu";
const SURE_MS = 11_000;
const YAY = [0.32, 0.72, 0, 1] as const;
const tl = (kurus: number) => `₺${Math.round(kurus / 100).toLocaleString("tr-TR")}`;

/** Havai fişek: tuval üstünde roket + patlama parçacıkları. */
function HavaiFisek() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const tuval = ref.current;
    const c = tuval?.getContext("2d");
    if (!tuval || !c) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const oran = Math.min(window.devicePixelRatio || 1, 2);
    let en = 0;
    let boy = 0;
    const boyutla = () => {
      en = window.innerWidth;
      boy = window.innerHeight;
      tuval.width = en * oran;
      tuval.height = boy * oran;
      c.setTransform(oran, 0, 0, oran, 0, 0);
    };
    boyutla();
    window.addEventListener("resize", boyutla);

    type Roket = { x: number; y: number; hy: number; hiz: number; renk: number };
    type Parca = { x: number; y: number; vx: number; vy: number; omur: number; yas: number; renk: number; boyut: number };
    const roketler: Roket[] = [];
    const parcalar: Parca[] = [];
    const RENKLER = [45, 28, 330, 200, 265, 150, 0];
    const at = () =>
      roketler.push({
        x: en * (0.12 + Math.random() * 0.76),
        y: boy + 10,
        hy: boy * (0.12 + Math.random() * 0.38),
        hiz: 9 + Math.random() * 4,
        renk: RENKLER[Math.floor(Math.random() * RENKLER.length)],
      });
    const patlat = (r: Roket) => {
      const adet = 46 + Math.floor(Math.random() * 26);
      for (let i = 0; i < adet; i++) {
        const aci = (Math.PI * 2 * i) / adet + Math.random() * 0.2;
        const hiz = 1.6 + Math.random() * 4.2;
        parcalar.push({
          x: r.x,
          y: r.y,
          vx: Math.cos(aci) * hiz,
          vy: Math.sin(aci) * hiz,
          omur: 55 + Math.random() * 35,
          yas: 0,
          renk: r.renk + (Math.random() * 24 - 12),
          boyut: 1.6 + Math.random() * 1.8,
        });
      }
    };

    let kare = 0;
    let sayac = 0;
    // Açılışta üçlü salvo
    at();
    setTimeout(at, 180);
    setTimeout(at, 360);
    const ciz = () => {
      kare = requestAnimationFrame(ciz);
      sayac += 1;
      if (sayac % 24 === 0) at();
      if (sayac % 90 === 0) {
        at();
        at();
      }
      // İz bırakarak sil (arka plan görünür kalsın)
      c.globalCompositeOperation = "destination-out";
      c.fillStyle = "rgba(0,0,0,0.22)";
      c.fillRect(0, 0, en, boy);
      c.globalCompositeOperation = "lighter";
      for (let i = roketler.length - 1; i >= 0; i--) {
        const r = roketler[i];
        r.y -= r.hiz;
        c.fillStyle = `hsl(${r.renk} 100% 75%)`;
        c.beginPath();
        c.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
        c.fill();
        if (r.y <= r.hy) {
          patlat(r);
          roketler.splice(i, 1);
        }
      }
      for (let i = parcalar.length - 1; i >= 0; i--) {
        const p = parcalar[i];
        p.yas += 1;
        p.vx *= 0.975;
        p.vy = p.vy * 0.975 + 0.055;
        p.x += p.vx;
        p.y += p.vy;
        const kalan = 1 - p.yas / p.omur;
        if (kalan <= 0) {
          parcalar.splice(i, 1);
          continue;
        }
        c.fillStyle = `hsl(${p.renk} 100% ${55 + kalan * 25}% / ${kalan})`;
        c.beginPath();
        c.arc(p.x, p.y, p.boyut * (0.5 + kalan * 0.5), 0, Math.PI * 2);
        c.fill();
      }
    };
    ciz();
    return () => {
      cancelAnimationFrame(kare);
      window.removeEventListener("resize", boyutla);
    };
  }, []);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}

/** Konfeti topları: iki alt köşeden kâğıt şeritler fışkırır, dönerek süzülür. */
function Konfeti({ renkler }: { renkler?: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const tuval = ref.current;
    const c = tuval?.getContext("2d");
    if (!tuval || !c) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const oran = Math.min(window.devicePixelRatio || 1, 2);
    const en = window.innerWidth;
    const boy = window.innerHeight;
    tuval.width = en * oran;
    tuval.height = boy * oran;
    c.setTransform(oran, 0, 0, oran, 0, 0);
    const RENK = renkler ?? ["#fbbf24", "#f59e0b", "#fde68a", "#ef4444", "#22c55e", "#3b82f6", "#a855f7", "#ec4899", "#ffffff"];
    type K = { x: number; y: number; vx: number; vy: number; a: number; va: number; s: number; w: number; h: number; renk: string; faz: number };
    const kagitlar: K[] = [];
    const patla = (solMu: boolean, adet: number) => {
      for (let i = 0; i < adet; i++) {
        const aci = solMu ? -Math.PI / 2 + 0.25 + Math.random() * 0.55 : -Math.PI / 2 - 0.25 - Math.random() * 0.55;
        const hiz = 11 + Math.random() * 10;
        kagitlar.push({
          x: solMu ? -10 : en + 10,
          y: boy * 0.92,
          vx: Math.cos(aci) * hiz * (en / 420),
          vy: Math.sin(aci) * hiz * (boy / 800) * 1.25,
          a: Math.random() * Math.PI,
          va: (Math.random() - 0.5) * 0.35,
          s: Math.random() * Math.PI * 2,
          w: 6 + Math.random() * 6,
          h: 10 + Math.random() * 8,
          renk: RENK[Math.floor(Math.random() * RENK.length)],
          faz: Math.random() * 10,
        });
      }
    };
    const zamanlar = [
      setTimeout(() => (patla(true, 90), patla(false, 90)), 1050),
      setTimeout(() => (patla(true, 60), patla(false, 60)), 4200),
      setTimeout(() => (patla(true, 110), patla(false, 110)), 6900),
    ];
    let kare = 0;
    const ciz = () => {
      kare = requestAnimationFrame(ciz);
      c.clearRect(0, 0, en, boy);
      for (let i = kagitlar.length - 1; i >= 0; i--) {
        const k = kagitlar[i];
        k.vx *= 0.985;
        k.vy = k.vy * 0.985 + 0.22;
        if (k.vy > 3.2) k.vy = 3.2;
        k.faz += 0.12;
        k.x += k.vx + Math.sin(k.faz) * 0.8;
        k.y += k.vy;
        k.a += k.va;
        if (k.y > boy + 30) {
          kagitlar.splice(i, 1);
          continue;
        }
        c.save();
        c.translate(k.x, k.y);
        c.rotate(k.a);
        c.scale(1, Math.cos(k.faz)); // dönerken parlayıp kararan kâğıt
        c.fillStyle = k.renk;
        c.fillRect(-k.w / 2, -k.h / 2, k.w, k.h);
        c.restore();
      }
    };
    ciz();
    return () => {
      cancelAnimationFrame(kare);
      zamanlar.forEach(clearTimeout);
    };
  }, [renkler]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 z-20 h-full w-full" aria-hidden />;
}

const YAGMUR = ["🏆", "🥇", "🎉", "⭐", "💰", "🎊", "👏", "🔥", "🏅", "✨", "🚛", "💪"];

/** Alttan yükselen ödül / kutlama simgeleri. */
function SimgeYagmuru({ simgeler = YAGMUR }: { simgeler?: string[] }) {
  const [ogeler] = useState(() =>
    Array.from({ length: 18 }, (_, i) => ({
      simge: simgeler[i % simgeler.length],
      sol: 4 + ((i * 53) % 92),
      gecikme: (i * 0.37) % 4.5,
      sure: 4.2 + ((i * 7) % 5) * 0.55,
      boyut: 22 + ((i * 11) % 4) * 7,
      salinim: i % 2 ? 26 : -26,
    }))
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {ogeler.map((o, i) => (
        <m.span
          key={i}
          className="absolute bottom-0"
          style={{ left: `${o.sol}%`, fontSize: o.boyut }}
          initial={{ y: 60, opacity: 0, rotate: 0 }}
          animate={{ y: "-108vh", opacity: [0, 1, 1, 0], x: [0, o.salinim, 0], rotate: [0, o.salinim / 2, 0] }}
          transition={{ duration: o.sure, delay: o.gecikme, repeat: Infinity, ease: "easeOut" }}
        >
          {o.simge}
        </m.span>
      ))}
    </div>
  );
}

function Rakam({ etiket, deger, para = true, gecikme, pembe = false }: { etiket: string; deger: number; para?: boolean; gecikme: number; pembe?: boolean }) {
  const [basla, setBasla] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setBasla(true), gecikme * 1000);
    return () => clearTimeout(t);
  }, [gecikme]);
  const d = useSayan(basla ? deger : 0, 1400);
  return (
    <m.div
      initial={{ opacity: 0, y: 26, scale: 0.85 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: gecikme, type: "spring", stiffness: 320, damping: 22 }}
      className={`min-w-0 flex-1 rounded-2xl border bg-white/10 px-2 py-2.5 text-center backdrop-blur ${pembe ? "border-[#fbcfe8]/40" : "border-[#fde68a]/30"}`}
    >
      <p className={`text-[11px] font-bold uppercase tracking-wider ${pembe ? "text-[#fbcfe8]" : "text-[#fde68a]"}`}>{etiket}</p>
      <p className="truncate text-[1.15rem] font-extrabold tabular-nums text-white">{para ? tl(d) : Math.round(d)}</p>
    </m.div>
  );
}

type SesHal = "yok" | "bekliyor" | "caliyor" | "kapali";

function Sahne({ k, kapat, ses, sesAc, sesDegistir, tur }: { k: AyinElemaniVeri; kapat: () => void; ses: SesHal; sesAc: () => void; sesDegistir: () => void; tur: number }) {
  const baslik = "AYIN ELEMANI";
  return (
    <m.div
      role="dialog"
      aria-modal="true"
      aria-label={`${k.ayAdi} ayının elemanı: ${k.ad}`}
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden px-6 text-white"
      style={{ background: "radial-gradient(120% 90% at 50% 35%, #3b2a7a 0%, #1a1446 45%, #07061a 100%)" }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.06 }}
      transition={{ duration: 0.45 }}
      onClick={() => (ses === "bekliyor" ? sesAc() : kapat())}
    >
      {/* Fotoğraf inerken beyaz parlama */}
      <m.div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-30 bg-white"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0.75, 0] }}
        transition={{ delay: 1.05, duration: 0.55, times: [0, 0.15, 1] }}
      />
      {/* Ses düğmesi */}
      {ses !== "yok" && (
        <m.button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (ses === "bekliyor") sesAc();
            else sesDegistir();
          }}
          className={`absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-40 flex items-center gap-1.5 rounded-full px-4 py-2 text-[14px] font-extrabold backdrop-blur ${
            ses === "bekliyor" ? "bg-[#fbbf24] text-[#1a1446]" : "bg-white/15 text-white"
          }`}
          animate={ses === "bekliyor" ? { scale: [1, 1.12, 1] } : { scale: 1 }}
          transition={ses === "bekliyor" ? { duration: 0.9, repeat: Infinity } : undefined}
          aria-label={ses === "caliyor" ? "Müziği kapat" : "Müziği aç"}
        >
          {ses === "caliyor" ? "🔊" : ses === "kapali" ? "🔇" : "🔊 Müziği aç"}
        </m.button>
      )}
      {/* Dönen ışık huzmeleri */}
      <m.div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[36%] h-[150vmax] w-[150vmax] -translate-x-1/2 -translate-y-1/2 opacity-25"
        style={{ background: "repeating-conic-gradient(from 0deg, #fde68a 0deg 6deg, transparent 6deg 24deg)", maskImage: "radial-gradient(circle, #000 0%, transparent 62%)", WebkitMaskImage: "radial-gradient(circle, #000 0%, transparent 62%)" }}
        animate={{ rotate: 360 }}
        transition={{ duration: 26, repeat: Infinity, ease: "linear" }}
      />
      <HavaiFisek />
      <SimgeYagmuru />
      <Konfeti />

      <m.div
        className="relative z-10 flex w-full max-w-sm flex-col items-center"
        animate={{ x: [0, 0, -10, 10, -7, 7, -3, 0], y: [0, 0, 6, -6, 4, -2, 0, 0] }}
        transition={{ delay: 1.05, duration: 0.5, times: [0, 0.01, 0.15, 0.3, 0.45, 0.6, 0.8, 1] }}
      >
        <m.p
          initial={{ opacity: 0, y: -18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.5, ease: YAY }}
          className="rounded-full border border-[#fde68a]/40 bg-white/10 px-4 py-1 text-[12.5px] font-bold uppercase tracking-[0.18em] text-[#fde68a] backdrop-blur"
        >
          {k.ayAdi} ayı
        </m.p>

        <h2 className="mt-3 flex flex-wrap justify-center text-[2.5rem] font-black leading-none tracking-[-0.02em]" aria-label={baslik}>
          {baslik.split("").map((harf, i) => (
            <m.span
              key={i}
              aria-hidden
              initial={{ opacity: 0, y: 40, rotateX: -90, scale: 0.4 }}
              animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }}
              transition={{ delay: 0.35 + i * 0.055, type: "spring", stiffness: 420, damping: 16 }}
              className="inline-block bg-gradient-to-b from-[#fff7c2] via-[#fbbf24] to-[#d97706] bg-clip-text text-transparent drop-shadow-[0_2px_14px_rgba(251,191,36,0.55)]"
              style={{ whiteSpace: "pre" }}
            >
              {harf}
            </m.span>
          ))}
        </h2>

        {/* Fotoğraf: altın halka + taç */}
        <m.div
          className="relative mt-9"
          initial={{ scale: 0, rotate: -25 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ delay: 1.05, type: "spring", stiffness: 240, damping: 13 }}
        >
          <m.span
            aria-hidden
            className="absolute -inset-4 rounded-full"
            style={{ background: "conic-gradient(from 0deg, #fde68a, #f59e0b, #fff7c2, #b45309, #fde68a)", filter: "blur(1px)" }}
            animate={{ rotate: 360 }}
            transition={{ duration: 5, repeat: Infinity, ease: "linear" }}
          />
          {[0, 0.18].map((g) => (
            <m.span
              key={g}
              aria-hidden
              className="absolute inset-0 rounded-full border-4 border-[#fde68a]"
              initial={{ scale: 1, opacity: 0 }}
              animate={{ scale: [1, 3.2], opacity: [0.9, 0] }}
              transition={{ delay: 1.15 + g, duration: 0.9, ease: "easeOut" }}
            />
          ))}
          <m.span
            aria-hidden
            className="absolute -inset-8 rounded-full bg-[#fbbf24]/30 blur-2xl"
            animate={{ opacity: [0.35, 0.9, 0.35], scale: [0.95, 1.1, 0.95] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />
          <span className="relative block rounded-full bg-[#1a1446] p-1.5">
            <SoforAvatar foto={k.foto} ad={k.ad} boyut={156} halka={false} />
          </span>
          <m.span
            aria-hidden
            className="absolute -top-12 left-1/2 text-[3.4rem] drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
            initial={{ y: -160, x: "-50%", opacity: 0, rotate: -30 }}
            animate={{ y: 0, x: "-50%", opacity: 1, rotate: [-30, 8, -4, 0] }}
            transition={{ delay: 1.7, type: "spring", stiffness: 260, damping: 11 }}
          >
            👑
          </m.span>
          <m.span
            aria-hidden
            className="absolute -bottom-3 -right-4 text-[3rem] drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
            initial={{ scale: 0, rotate: 60 }}
            animate={{ scale: [0, 1.35, 1], rotate: [60, -10, 0] }}
            transition={{ delay: 2.1, duration: 0.7, ease: YAY }}
          >
            🏆
          </m.span>
        </m.div>

        <m.p
          initial={{ opacity: 0, scale: 0.6, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ delay: 2.0, type: "spring", stiffness: 300, damping: 15 }}
          className="mt-8 text-center text-[2rem] font-black leading-tight tracking-[-0.02em] drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)]"
        >
          {k.ad}
        </m.p>
        {k.plaka && (
          <m.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.3 }} className="mt-1 text-[14px] font-semibold text-[#c7cffd]">
            {k.plaka}
          </m.p>
        )}
        <m.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 2.6, duration: 0.5 }}
          className="mt-2 text-center text-[15px] font-bold text-[#fde68a]"
        >
          Tebrikler! Bu ayın yıldızı sensin 🎉
        </m.p>

        <div className="mt-6 flex w-full gap-2">
          <Rakam etiket="Kâr" deger={k.kar} gecikme={3.0} />
          <Rakam etiket="Ciro" deger={k.ciro} gecikme={3.25} />
          <Rakam etiket="Sefer" deger={k.sefer} para={false} gecikme={3.5} />
        </div>

        <m.button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            kapat();
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 4 }}
          className="mt-7 rounded-full bg-white/15 px-6 py-2.5 text-[14px] font-bold backdrop-blur"
        >
          Kapat
        </m.button>
      </m.div>

      {/* Süre sayacı */}
      <span className="absolute inset-x-0 bottom-0 h-1.5 bg-white/10" aria-hidden>
        <m.span key={tur} className="block h-full origin-left bg-gradient-to-r from-[#fde68a] to-[#f59e0b]" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: SURE_MS / 1000, ease: "linear" }} />
      </span>
    </m.div>
  );
}

const PRENSES_SIMGE = ["👑", "💖", "🎀", "🌸", "✨", "🦄", "💅", "🧚", "💕", "🩷", "🍭", "💄"];
const PRENSES_RENK = ["#f9a8d4", "#ec4899", "#fbcfe8", "#ffffff", "#c084fc", "#fde68a", "#f472b6"];

/** Kabarık prenses elbisesi (fotoğraf baş olur). */
function Elbise() {
  const parilti = [[60, 150], [95, 105], [150, 140], [182, 160], [120, 165], [75, 172]];
  return (
    <svg viewBox="0 0 240 190" className="absolute left-1/2 top-[104px] w-[250px] -translate-x-1/2" aria-hidden>
      <defs>
        <linearGradient id="pr-etek" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f9a8d4" />
          <stop offset="1" stopColor="#db2777" />
        </linearGradient>
        <linearGradient id="pr-govde" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbcfe8" />
          <stop offset="1" stopColor="#f472b6" />
        </linearGradient>
      </defs>
      <ellipse cx="78" cy="22" rx="20" ry="15" fill="#fbcfe8" stroke="#ec4899" strokeWidth="2" />
      <ellipse cx="162" cy="22" rx="20" ry="15" fill="#fbcfe8" stroke="#ec4899" strokeWidth="2" />
      <path d="M92 8 Q120 20 148 8 L140 62 Q120 70 100 62 Z" fill="url(#pr-govde)" stroke="#db2777" strokeWidth="2" />
      <path d="M120 14 L120 62 M106 24 L134 24 M108 36 L132 36 M110 48 L130 48" stroke="#fff" strokeWidth="1.6" opacity="0.8" />
      <path d="M100 60 Q40 120 14 178 Q120 196 226 178 Q200 120 140 60 Q120 68 100 60 Z" fill="url(#pr-etek)" stroke="#be185d" strokeWidth="2" />
      <path d="M14 178 q14 -12 28 0 q14 -12 28 0 q14 -12 28 0 q14 -12 28 0 q14 -12 28 0 q14 -12 28 0 q14 -12 28 0 q14 -12 28 0" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.9" />
      <path d="M50 120 Q120 138 190 120" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" />
      <path d="M120 62 l-16 -9 v18 z M120 62 l16 -9 v18 z" fill="#be185d" />
      <circle cx="120" cy="62" r="5" fill="#fde68a" />
      {parilti.map(([x, y], i) => (
        <path key={i} d={`M${x} ${y - 6} L${x + 2} ${y - 2} L${x + 6} ${y} L${x + 2} ${y + 2} L${x} ${y + 6} L${x - 2} ${y + 2} L${x - 6} ${y} L${x - 2} ${y - 2} Z`} fill="#fff" opacity="0.9" />
      ))}
    </svg>
  );
}

function Tac() {
  return (
    <svg viewBox="0 0 100 50" className="w-[92px]" aria-hidden>
      <path d="M8 44 L14 14 L32 32 L50 4 L68 32 L86 14 L92 44 Z" fill="#fde68a" stroke="#d97706" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="50" cy="8" r="5" fill="#ec4899" />
      <circle cx="14" cy="15" r="4" fill="#a855f7" />
      <circle cx="86" cy="15" r="4" fill="#a855f7" />
      <circle cx="50" cy="34" r="6" fill="#f472b6" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}

function PrensesSahne({
  p,
  ayAdi,
  kapat,
  ses,
  sesAc,
  sesDegistir,
  tur,
}: {
  p: NonNullable<AyinElemaniVeri["prenses"]>;
  ayAdi: string;
  kapat: () => void;
  ses: SesHal;
  sesAc: () => void;
  sesDegistir: () => void;
  tur: number;
}) {
  const baslik = "AYIN PRENSESİ";
  return (
    <m.div
      role="dialog"
      aria-modal="true"
      aria-label={`${ayAdi} ayının prensesi: ${p.ad}`}
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden px-6 text-white"
      style={{ background: "radial-gradient(120% 90% at 50% 35%, #f472b6 0%, #9d174d 50%, #3b0a2a 100%)" }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.06 }}
      transition={{ duration: 0.45 }}
      onClick={() => (ses === "bekliyor" ? sesAc() : kapat())}
    >
      <m.div aria-hidden className="pointer-events-none absolute inset-0 z-30 bg-white" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.7, 0] }} transition={{ delay: 0.95, duration: 0.5, times: [0, 0.15, 1] }} />
      {ses !== "yok" && (
        <m.button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (ses === "bekliyor") sesAc();
            else sesDegistir();
          }}
          className={`absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-40 rounded-full px-4 py-2 text-[14px] font-extrabold backdrop-blur ${ses === "bekliyor" ? "bg-white text-[#9d174d]" : "bg-white/20 text-white"}`}
          animate={ses === "bekliyor" ? { scale: [1, 1.12, 1] } : { scale: 1 }}
          transition={ses === "bekliyor" ? { duration: 0.9, repeat: Infinity } : undefined}
          aria-label={ses === "caliyor" ? "Müziği kapat" : "Müziği aç"}
        >
          {ses === "caliyor" ? "🔊" : ses === "kapali" ? "🔇" : "🔊 Müziği aç"}
        </m.button>
      )}
      <m.div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[38%] h-[150vmax] w-[150vmax] -translate-x-1/2 -translate-y-1/2 opacity-25"
        style={{ background: "repeating-conic-gradient(from 0deg, #fff 0deg 5deg, transparent 5deg 20deg)", maskImage: "radial-gradient(circle, #000 0%, transparent 60%)", WebkitMaskImage: "radial-gradient(circle, #000 0%, transparent 60%)" }}
        animate={{ rotate: -360 }}
        transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
      />
      <SimgeYagmuru simgeler={PRENSES_SIMGE} />
      <Konfeti renkler={PRENSES_RENK} />

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center">
        <m.p initial={{ opacity: 0, y: -18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, duration: 0.5, ease: YAY }} className="rounded-full border border-white/40 bg-white/15 px-4 py-1 text-[12.5px] font-bold uppercase tracking-[0.18em] backdrop-blur">
          {ayAdi} ayı
        </m.p>
        <h2 className="mt-2 flex flex-wrap justify-center text-[2.3rem] font-black leading-none tracking-[-0.02em]" aria-label={baslik}>
          {baslik.split("").map((harf, i) => (
            <m.span
              key={i}
              aria-hidden
              initial={{ opacity: 0, y: -60, rotate: i % 2 ? 40 : -40 }}
              animate={{ opacity: 1, y: [-60, 8, 0], rotate: [i % 2 ? 40 : -40, i % 2 ? -10 : 10, 0] }}
              transition={{ delay: 0.25 + i * 0.05, duration: 0.6, ease: "easeOut" }}
              className="inline-block bg-gradient-to-b from-white via-[#fbcfe8] to-[#f9a8d4] bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(236,72,153,0.8)]"
              style={{ whiteSpace: "pre" }}
            >
              {harf}
            </m.span>
          ))}
        </h2>

        {/* Prenses: fotoğraf baş, taç + elbise; yukarıdan düşer, sonra sağa sola salınır */}
        <m.div className="relative mt-4 h-[300px] w-[260px]" initial={{ y: -420, rotate: -20 }} animate={{ y: 0, rotate: [-20, 6, -4, 0] }} transition={{ delay: 0.75, duration: 0.7, ease: "easeOut" }}>
          <m.div className="absolute inset-0 origin-bottom" animate={{ rotate: [-4, 4, -4] }} transition={{ delay: 1.5, duration: 1.6, repeat: Infinity, ease: "easeInOut" }}>
            <Elbise />
            <div className="absolute left-1/2 top-0 -translate-x-1/2">
              <m.span aria-hidden className="absolute -inset-3 rounded-full" style={{ background: "conic-gradient(from 0deg, #f9a8d4, #fff, #ec4899, #fbcfe8, #f9a8d4)" }} animate={{ rotate: 360 }} transition={{ duration: 4, repeat: Infinity, ease: "linear" }} />
              {Array.from({ length: 8 }, (_, i) => (
                <span key={i} aria-hidden className="absolute left-1/2 top-1/2 -ml-2 -mt-2" style={{ transform: `rotate(${i * 45}deg) translateY(-72px)` }}>
                  <m.span className="block text-[15px]" animate={{ scale: [0.8, 1.3, 0.8] }} transition={{ duration: 1, delay: i * 0.12, repeat: Infinity }}>
                    💖
                  </m.span>
                </span>
              ))}
              <span className="relative block rounded-full bg-[#9d174d] p-1">
                <SoforAvatar foto={p.foto} ad={p.ad} boyut={108} halka={false} />
                <span aria-hidden className="absolute bottom-[28%] left-[14%] h-4 w-6 rounded-full bg-[#f472b6]/70 blur-[3px]" />
                <span aria-hidden className="absolute bottom-[28%] right-[14%] h-4 w-6 rounded-full bg-[#f472b6]/70 blur-[3px]" />
              </span>
              <m.span aria-hidden className="absolute -top-11 left-1/2" initial={{ y: -200, x: "-50%", opacity: 0 }} animate={{ y: 0, x: "-50%", opacity: 1, rotate: [0, -12, 8, 0] }} transition={{ delay: 1.6, type: "spring", stiffness: 260, damping: 10 }}>
                <Tac />
              </m.span>
              <m.span aria-hidden className="absolute -right-10 top-10 text-[2.2rem]" initial={{ scale: 0 }} animate={{ scale: [0, 1.4, 1] }} transition={{ delay: 2.4, duration: 0.5 }}>
                💋
              </m.span>
            </div>
          </m.div>
          <m.span aria-hidden className="absolute -left-6 top-24 origin-bottom-right text-[2.6rem]" animate={{ rotate: [-25, 25, -25] }} transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut" }}>
            🪄
          </m.span>
        </m.div>

        <m.p initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 2.0, type: "spring", stiffness: 300, damping: 14 }} className="mt-1 text-center text-[1.8rem] font-black leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.4)]">
          {p.ad}
        </m.p>
        {p.plaka && (
          <m.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.2 }} className="text-[13px] font-semibold text-[#fbcfe8]">
            {p.plaka}
          </m.p>
        )}
        <m.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2.5, duration: 0.5 }} className="mt-1.5 text-center text-[14.5px] font-bold text-[#fff1f8]">
          Bu ay biraz fazla dinlendin prenses 😄 Gelecek ay taç senin olsun! 💅
        </m.p>
        <div className="mt-4 flex w-full gap-2">
          <Rakam etiket="Kâr" deger={p.kar} gecikme={2.9} pembe />
          <Rakam etiket="Ciro" deger={p.ciro} gecikme={3.1} pembe />
          <Rakam etiket="Sefer" deger={p.sefer} para={false} gecikme={3.3} pembe />
        </div>
        <m.button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            kapat();
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 4 }}
          className="mt-5 rounded-full bg-white/20 px-6 py-2.5 text-[14px] font-bold backdrop-blur"
        >
          Kapat
        </m.button>
      </div>
      <span className="absolute inset-x-0 bottom-0 h-1.5 bg-white/10" aria-hidden>
        <m.span key={tur} className="block h-full origin-left bg-gradient-to-r from-white to-[#f9a8d4]" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: SURE_MS / 1000, ease: "linear" }} />
      </span>
    </m.div>
  );
}

/**
 * Ayın elemanı: ayın ilk haftası uygulama her açılışta (oturum başına bir kez) kutlama + müzik.
 * Hafta bitince yalnız "?kutlama" (bildirimden gelince) ile oynar. Rozet şeridindeki "İzle" her zaman açar.
 */
export default function AyinElemaniKutlama({ k }: { k: AyinElemaniVeri }) {
  const [tarayici, setTarayici] = useState(false);
  const [sahne, setSahne] = useState<null | "eleman" | "prenses">(null);
  const zincir = useRef(false); // otomatik açılışta elemandan sonra prenses gelir
  const [ses, setSes] = useState<SesHal>("yok");
  const [tur, setTur] = useState(0);
  const muzik = useRef<ReturnType<typeof kutlamaMuzigi> | null>(null);

  useEffect(() => {
    let goruldu = false;
    try {
      goruldu = sessionStorage.getItem(GORULDU) === k.ay;
    } catch {
      goruldu = false;
    }
    const zorla = new URLSearchParams(window.location.search).has("kutlama");
    const t = setTimeout(() => {
      setTarayici(true);
      if ((k.ilkHafta && !goruldu) || zorla) {
        zincir.current = true;
        setSahne("eleman");
      }
    }, 500);
    return () => clearTimeout(t);
  }, [k.ay, k.ilkHafta]);

  const kapat = useCallback(() => {
    setSahne((h) => {
      if (h === "eleman" && zincir.current && k.prenses) {
        zincir.current = false;
        setTimeout(() => setSahne("prenses"), 450);
      }
      return null;
    });
  }, [k.prenses]);

  // Müzik: açılınca dene; telefon izin vermezse "Müziği aç" düğmesi yanıp söner
  useEffect(() => {
    if (!sahne) return;
    const mz = kutlamaMuzigi(sahne);
    muzik.current = mz;
    let iptal = false;
    void mz.baslat().then((ok) => {
      if (!iptal) setSes(ok ? "caliyor" : "bekliyor");
    });
    return () => {
      iptal = true;
      mz.durdur();
      muzik.current = null;
      setSes("yok");
    };
  }, [sahne]);

  const sesAc = useCallback(() => {
    const mz = muzik.current;
    if (!mz) return;
    void mz.baslat().then((ok) => {
      if (!ok) return;
      setSes("caliyor");
      setTur((t) => t + 1); // müzik baştan çaldığı için süre de baştan
    });
  }, []);

  const sesDegistir = useCallback(() => {
    setSes((h) => {
      const yeni = h === "caliyor" ? "kapali" : "caliyor";
      muzik.current?.sessiz(yeni === "kapali");
      return yeni;
    });
  }, []);

  const acik = sahne !== null;
  useEffect(() => {
    if (!acik) return;
    try {
      sessionStorage.setItem(GORULDU, k.ay);
    } catch {
      /* gizli sekme: her girişte oynar */
    }
    if (new URLSearchParams(window.location.search).has("kutlama")) window.history.replaceState(null, "", window.location.pathname);
    try {
      navigator.vibrate?.([90, 50, 90, 50, 200]);
    } catch {
      /* titreşim yok */
    }
    const onceki = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = onceki;
    };
  }, [acik, k.ay]);

  useEffect(() => {
    if (!sahne) return;
    const t = setTimeout(kapat, SURE_MS);
    return () => clearTimeout(t);
  }, [sahne, tur, kapat]);

  return (
    <>
      {k.rozet && (
        <m.button
          type="button"
          onClick={() => {
            zincir.current = false;
            setSahne("eleman");
          }}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: YAY }}
          whileTap={{ scale: 0.97 }}
          className="relative mb-3 flex w-full items-center gap-3 overflow-hidden rounded-[1.3rem] px-3.5 py-3 text-left text-white shadow-[0_10px_28px_-12px_rgba(217,119,6,0.7)]"
          style={{ background: "linear-gradient(120deg, #b45309 0%, #f59e0b 45%, #fbbf24 100%)" }}
        >
          <m.span
            aria-hidden
            className="absolute inset-y-0 w-1/3 -skew-x-12 bg-white/30 blur-md"
            initial={{ left: "-40%" }}
            animate={{ left: "130%" }}
            transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 1.6, ease: "easeInOut" }}
          />
          <span className="relative rounded-full bg-white/25 p-0.5">
            <SoforAvatar foto={k.foto} ad={k.ad} boyut={46} halka={false} />
          </span>
          <span className="relative min-w-0 flex-1">
            <span className="block text-[11.5px] font-bold uppercase tracking-wider text-[#fff7c2]">🏆 {k.ayAdi} ayının elemanı</span>
            <span className="block truncate text-[16.5px] font-extrabold">{k.ad}</span>
          </span>
          <span className="relative shrink-0 rounded-full bg-white/25 px-3 py-1.5 text-[12.5px] font-bold">İzle ▶</span>
        </m.button>
      )}
      {k.rozet && k.prenses && (
        <m.button
          type="button"
          onClick={() => {
            zincir.current = false;
            setSahne("prenses");
          }}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1, ease: YAY }}
          whileTap={{ scale: 0.97 }}
          className="relative mb-3 flex w-full items-center gap-3 overflow-hidden rounded-[1.3rem] px-3.5 py-3 text-left text-white shadow-[0_10px_28px_-12px_rgba(219,39,119,0.7)]"
          style={{ background: "linear-gradient(120deg, #9d174d 0%, #ec4899 50%, #f9a8d4 100%)" }}
        >
          <m.span
            aria-hidden
            className="absolute inset-y-0 w-1/3 -skew-x-12 bg-white/30 blur-md"
            initial={{ left: "-40%" }}
            animate={{ left: "130%" }}
            transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 2.2, ease: "easeInOut" }}
          />
          <span className="relative rounded-full bg-white/25 p-0.5">
            <SoforAvatar foto={k.prenses.foto} ad={k.prenses.ad} boyut={46} halka={false} />
            <m.span aria-hidden className="absolute -top-3 left-1/2 -translate-x-1/2 text-[18px]" animate={{ rotate: [-10, 10, -10] }} transition={{ duration: 1.4, repeat: Infinity }}>
              👑
            </m.span>
          </span>
          <span className="relative min-w-0 flex-1">
            <span className="block text-[11.5px] font-bold uppercase tracking-wider text-[#fff1f8]">👸 {k.ayAdi} ayının prensesi</span>
            <span className="block truncate text-[16.5px] font-extrabold">{k.prenses.ad} 💅</span>
          </span>
          <span className="relative shrink-0 rounded-full bg-white/25 px-3 py-1.5 text-[12.5px] font-bold">İzle ▶</span>
        </m.button>
      )}
      {tarayici &&
        createPortal(
          <AnimatePresence>
            {sahne === "eleman" && <Sahne key="eleman" k={k} kapat={kapat} ses={ses} sesAc={sesAc} sesDegistir={sesDegistir} tur={tur} />}
            {sahne === "prenses" && k.prenses && <PrensesSahne key="prenses" p={k.prenses} ayAdi={k.ayAdi} kapat={kapat} ses={ses} sesAc={sesAc} sesDegistir={sesDegistir} tur={tur} />}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
