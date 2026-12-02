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
      className="mt-4 rounded-[1.3rem] border border-[#fde68a]/40 bg-white/[0.07] p-3 backdrop-blur"
    >
      <label htmlFor="peri-konu" className="block text-[13px] font-extrabold text-[#fde68a]">
        🔎 Peri&apos;ye sor — dünyada bu konuda neler yapılmış?
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="peri-konu"
          value={konu}
          onChange={(e) => setKonu(e.target.value)}
          maxLength={200}
          placeholder="Örn: WhatsApp'tan sesli sipariş alan yapay zekâ, düğün videosu otomatik kurgu…"
          className="min-w-0 flex-1 rounded-xl bg-white/90 px-3 py-2.5 text-[14px] text-[#1e1b4b] outline-none"
        />
        <button type="submit" disabled={bekliyor || konu.trim().length < 3} className="shrink-0 rounded-xl bg-[#fde68a] px-4 text-[14px] font-extrabold text-[#1e1b4b] disabled:opacity-50">
          {bekliyor ? "…" : "Sor"}
        </button>
      </div>
      {mesaj && <p className="mt-2 text-[12.5px] text-[#e0e7ff]">{mesaj}</p>}
    </form>
  );
}
