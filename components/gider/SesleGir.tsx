"use client";

import { useEffect, useRef, useState } from "react";

export type SesGiderCevap = {
  yazi: string;
  sonuc: {
    okunabildi: boolean;
    firmaAdi: string | null;
    tarih: string | null;
    toplamTutarTl: number | null;
    kdvTutarTl: number | null;
    kdvDahilMi: boolean;
    kategori: string;
    litre: number | null;
    aciklama: string | null;
  } | null;
};

const EN_UZUN_SN = 45;

/** "Sesle söyle": basılı tut değil, bas-konuş-bitir. Kayıt → /api/ai/ses-gider → forma basılır. */
export default function SesleGir({
  onSonuc,
  onDurum,
}: {
  onSonuc: (c: SesGiderCevap) => void;
  onDurum: (d: { durum: "okuyor" | "tamam" | "hata"; mesaj: string } | null) => void;
}) {
  const [kayit, setKayit] = useState(false);
  const [sn, setSn] = useState(0);
  const kaydedici = useRef<MediaRecorder | null>(null);
  const parcalar = useRef<Blob[]>([]);
  const sayac = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (sayac.current) window.clearInterval(sayac.current);
      kaydedici.current?.stream.getTracks().forEach((t) => t.stop());
    },
    []
  );

  async function baslat() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onDurum({ durum: "hata", mesaj: "Bu tarayıcı ses kaydetmiyor — elle doldur." });
      return;
    }
    try {
      const akis = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tur = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(akis, tur ? { mimeType: tur } : undefined);
      parcalar.current = [];
      r.ondataavailable = (e) => e.data.size > 0 && parcalar.current.push(e.data);
      r.onstop = () => {
        akis.getTracks().forEach((t) => t.stop());
        void gonder(new Blob(parcalar.current, { type: r.mimeType || "audio/webm" }));
      };
      kaydedici.current = r;
      r.start();
      setKayit(true);
      setSn(0);
      onDurum({ durum: "okuyor", mesaj: "Dinliyorum… söyle, bitince «Bitti»ye bas." });
      sayac.current = window.setInterval(() => {
        setSn((s) => {
          if (s + 1 >= EN_UZUN_SN) bitir();
          return s + 1;
        });
      }, 1000);
    } catch {
      onDurum({ durum: "hata", mesaj: "Mikrofon izni verilmedi — tarayıcıdan izin ver ya da elle doldur." });
    }
  }

  function bitir() {
    if (sayac.current) window.clearInterval(sayac.current);
    sayac.current = null;
    setKayit(false);
    if (kaydedici.current?.state === "recording") kaydedici.current.stop();
  }

  async function gonder(ses: Blob) {
    if (ses.size < 2000) {
      onDurum({ durum: "hata", mesaj: "Ses çok kısa, tekrar dene." });
      return;
    }
    onDurum({ durum: "okuyor", mesaj: "Söylediğin yazıya çevriliyor…" });
    try {
      const form = new FormData();
      const uzanti = ses.type.includes("mp4") ? "m4a" : ses.type.includes("ogg") ? "ogg" : "webm";
      form.append("ses", ses, `ses.${uzanti}`);
      const yanit = await fetch("/api/ai/ses-gider", { method: "POST", body: form });
      const veri = (await yanit.json().catch(() => ({}))) as SesGiderCevap & { hata?: string };
      if (!yanit.ok) return onDurum({ durum: "hata", mesaj: veri.hata || "Ses okunamadı, elle doldur." });
      onSonuc(veri);
    } catch {
      onDurum({ durum: "hata", mesaj: "Bağlantı yok — elle doldur." });
    }
  }

  return (
    <button
      type="button"
      onClick={kayit ? bitir : baslat}
      className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-[15px] font-bold ${
        kayit ? "animate-pulse bg-[#dc2626] text-white" : "bg-[#eef0ff] text-[#4338ca]"
      }`}
      aria-label={kayit ? "Kaydı bitir" : "Gideri sesle söyle"}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
      {kayit ? `Bitti (${sn} sn)` : "Sesle söyle — «Bolu'da mazot, 4.500 lira»"}
    </button>
  );
}
