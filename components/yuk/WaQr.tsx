"use client";

import { useEffect, useState } from "react";

/** Yük ekranında WhatsApp eşleme QR'ı: 4 sn'de bir tazelenir (WhatsApp QR'ı ~20 sn'de bir değişir). */
export default function WaQr() {
  const [src, setSrc] = useState<string | null>(null);
  const [yok, setYok] = useState(false);

  useEffect(() => {
    let iptal = false;
    let sonUrl: string | null = null;
    async function getir() {
      try {
        const r = await fetch("/api/ai/wa-qr", { cache: "no-store" });
        if (iptal) return;
        if (!r.ok) {
          setYok(true);
          return;
        }
        const url = URL.createObjectURL(await r.blob());
        if (sonUrl) URL.revokeObjectURL(sonUrl);
        sonUrl = url;
        setSrc(url);
        setYok(false);
      } catch {
        /* bir sonraki turda tekrar */
      }
    }
    void getir();
    const t = window.setInterval(getir, 4000);
    return () => {
      iptal = true;
      window.clearInterval(t);
      if (sonUrl) URL.revokeObjectURL(sonUrl);
    };
  }, []);

  return (
    <span className="mt-2 block">
      {src && !yok ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="WhatsApp QR" className="h-[240px] w-[240px] rounded-xl bg-white p-2" />
      ) : (
        <span className="block font-semibold">QR hazırlanıyor… (süresi dolduysa «Yeni kod al»a bas)</span>
      )}
      <span className="mt-1 block">
        Telefonda WhatsApp → Ayarlar → Bağlı cihazlar → Cihaz bağla → bu QR&apos;ı okut.
      </span>
    </span>
  );
}
