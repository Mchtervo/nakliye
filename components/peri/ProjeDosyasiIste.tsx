"use client";

import { useState, useTransition } from "react";
import { projeDosyasiIste } from "@/app/peri/actions";

/** "Şunun için uygulama yapmak istiyorum" → Peri derin araştırıp tam proje dosyası hazırlar. */
export default function ProjeDosyasiIste() {
  const [metin, setMetin] = useState("");
  const [mesaj, setMesaj] = useState("");
  const [bekliyor, basla] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        basla(async () => {
          const r = await projeDosyasiIste(metin);
          setMesaj(r.ok ? "🏗️ Tamam! Peri derin araştırmaya başlıyor (~15-30 dk). Bitince bildirim gelecek, dosya burada ve GitHub'da olacak." : `⚠️ ${r.hata}`);
          if (r.ok) setMetin("");
        });
      }}
      className="mt-1 rounded-[1.3rem] bg-white p-3.5 shadow-sm"
    >
      <label htmlFor="proje-istek" className="block text-[14px] font-extrabold text-[#0f766e]">
        🏗️ Yeni proje dosyası — &quot;şunun için uygulama yapmak istiyorum&quot;
      </label>
      <p className="mt-1 text-[12px] text-[#6b7290]">Peri piyasayı, rakipleri, dünyadaki en iyi örnekleri, teknolojiyi araştırır; özellikler, ekranlar, mimari, yol haritası ve Claude için başlangıç talimatıyla tam dosya hazırlar.</p>
      <textarea
        id="proje-istek"
        value={metin}
        onChange={(e) => setMetin(e.target.value)}
        maxLength={300}
        rows={3}
        placeholder="Örn: Mobilya fabrikası (kuruyemiş dükkânı ve ev mobilyası yapıyor) için müşteriye 3D tasarım + teklif + sipariş takibi sunan satış uygulaması"
        className="mt-2 w-full rounded-xl bg-[#f3f5fc] px-3 py-2.5 text-[14px] text-[#0e1534] outline-none"
      />
      <button type="submit" disabled={bekliyor || metin.trim().length < 10} className="mt-2 rounded-xl bg-[#14b8a6] px-4 py-2 text-[14px] font-extrabold text-white disabled:opacity-50">
        {bekliyor ? "…" : "Proje dosyası hazırla"}
      </button>
      {mesaj && <p className="mt-2 text-[12.5px] text-[#3b4262]">{mesaj}</p>}
    </form>
  );
}
