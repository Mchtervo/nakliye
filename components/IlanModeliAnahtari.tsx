"use client";

import { ilanModeliDegistir } from "@/app/ai-actions";
import AksiyonButonu from "@/components/AksiyonButonu";

/** İlan okuma modeli: Doğrudan Claude (varsayılan) ya da önce ücretsiz EVREN. */
export default function IlanModeliAnahtari({ evren }: { evren: boolean }) {
  return (
    <div className="space-y-2.5 rounded-2xl border border-white/10 p-3.5">
      <h3 className="font-display text-base font-bold text-paper">İlan okuma modeli</h3>
      <p className="text-sm text-paper">
        Şu an:{" "}
        <strong>
          {evren
            ? "EVREN önce (ücretsiz), eksik/hatalı cevapta Claude"
            : "Doğrudan Claude (önerilen, yüksek doğruluk)"}
        </strong>
      </p>
      <p className="text-xs leading-relaxed text-paper/70">
        Doğrudan Claude grup ve kanal mesajlarındaki ters rotaları, uzun ilçe/OSB adlarını ve çoklu listeleri en doğru okuyan modeldir.
      </p>
      <div className="flex flex-wrap gap-2">
        <AksiyonButonu calistir={() => ilanModeliDegistir("NANO")} etiket={!evren ? "✓ Doğrudan Claude açık" : "Doğrudan Claude kullan"} />
        <AksiyonButonu calistir={() => ilanModeliDegistir("EVREN")} etiket={evren ? "✓ EVREN açık" : "EVREN'i aç (ücretsiz)"} />
      </div>
    </div>
  );
}
