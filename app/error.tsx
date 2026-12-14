"use client";

import Link from "next/link";
import { useEffect } from "react";
import { anaYazi } from "@/components/ana/yazi";
import { geriDoldurmaIste } from "@/components/Guncelleme";

/**
 * Sayfa hatası: önceden hiçbir hata ekranı yoktu; Next.js'in hazır sayfası
 * koyu modda simsiyah görünüyordu ("ekran karardı"). Kayıtlar kaybolmaz.
 */
export default function Hata({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[sayfa hatası]", error);
    // Güncelleme sonrası eski açık sayfa (eski Server Action / parça) → bir kez kendiliğinden yenile
    if (/Server Action|unexpected response|ChunkLoad|Loading chunk|dynamically imported module/i.test(error?.message ?? "")) {
      const son = Number(sessionStorage.getItem("hata_yenile") || 0);
      if (Date.now() - son > 60_000) {
        sessionStorage.setItem("hata_yenile", String(Date.now()));
        // Gönderilen formun yazılanları Guncelleme'de saklandı: yenilenince geri dolsun
        geriDoldurmaIste();
        window.location.reload();
      }
    }
  }, [error]);

  return (
    <div className={`ana ${anaYazi.variable}`}>
      <div className="ana-ic flex min-h-[70dvh] flex-col items-center justify-center gap-4 py-10 text-center">
        <p className="text-[2.4rem]" aria-hidden>
          ⚠️
        </p>
        <h1 className="text-[1.4rem] font-extrabold">Sayfa açılamadı</h1>
        <p className="max-w-xs text-[14.5px] text-[var(--a-ikincil)]">
          Bağlantı yavaş olabilir. Kaydettiğin bilgiler duruyor; tekrar dene.
        </p>
        <button type="button" onClick={() => { reset(); window.location.reload(); }} className="ana-ana-dugme w-full max-w-xs">
          Tekrar dene
        </button>
        <Link href="/" className="text-[14px] font-bold text-[var(--a-indigo)]">
          Ana sayfaya dön
        </Link>
      </div>
    </div>
  );
}
