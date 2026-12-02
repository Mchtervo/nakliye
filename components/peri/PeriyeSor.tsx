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
      className="mt-3 rounded-[1.3rem] bg-white p-3.5 shadow-sm"
    >
      <label htmlFor="peri-konu" className="block text-[13.5px] font-extrabold text-[#3730a3]">
        🔎 Peri&apos;ye sor — dünyada bu konuda neler yapılmış?
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="peri-konu"
          value={konu}
          onChange={(e) => setKonu(e.target.value)}
          maxLength={200}
          placeholder="Örn: WhatsApp'tan sesli sipariş alan yapay zekâ, düğün videosu otomatik kurgu…"
          className="min-w-0 flex-1 rounded-xl bg-[#f3f5fc] px-3 py-2.5 text-[14px] text-[#0e1534] outline-none"
        />
        <button type="submit" disabled={bekliyor || konu.trim().length < 3} className="shrink-0 rounded-xl bg-[#4f46e5] px-4 text-[14px] font-extrabold text-white disabled:opacity-50">
          {bekliyor ? "…" : "Sor"}
        </button>
      </div>
      {mesaj && <p className="mt-2 text-[12.5px] text-[#3b4262]">{mesaj}</p>}
    </form>
  );
}
