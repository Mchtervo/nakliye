"use client";

import { useState, useTransition } from "react";
import { periyeSor } from "@/app/peri/actions";

/** Konu yaz → peri o konuda dünyada ne yapılmış diye özel araştırma yapar (~5 dk). */
export default function PeriyeSor() {
  const [konu, setKonu] = useState("");
  const [mesaj, setMesaj] = useState("");
  const [bekliyor, basla] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        basla(async () => {
          const r = await periyeSor(konu);
          setMesaj(r.ok ? "🧚 Tamam! Peri araştırmaya başlıyor, ~5 dakika içinde sonuçlar burada." : `⚠️ ${r.hata}`);
          if (r.ok) setKonu("");
        });
      }}
      className="peri-kart mt-3 p-4"
    >
      <label htmlFor="peri-konu" className="block text-[15px] font-bold">
        Peri&apos;ye sor
        <span className="mt-0.5 block text-[13px] font-normal text-[var(--p-soluk)]">Bir konu yaz; Peri dünyada bu konuda neler yapıldığını araştırsın (~5 dk).</span>
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="peri-konu"
          value={konu}
          onChange={(e) => setKonu(e.target.value)}
          maxLength={200}
          placeholder="Örn: WhatsApp'tan sesli sipariş alan yapay zekâ, düğün videosu otomatik kurgu…"
          className="peri-girdi min-w-0 flex-1"
        />
        <button type="submit" disabled={bekliyor || konu.trim().length < 3} className="peri-dugme peri-dugme-ana shrink-0 disabled:opacity-50">
          {bekliyor ? "…" : "Sor"}
        </button>
      </div>
      {mesaj && <p className="mt-2 text-[13px] text-[var(--p-soluk)]">{mesaj}</p>}
    </form>
  );
}
