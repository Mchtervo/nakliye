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
      className="peri-kart mt-3 p-4"
    >
      <label htmlFor="proje-istek" className="block text-[15px] font-bold">
        Yeni proje dosyası
      </label>
      <p className="mt-0.5 text-[13px] text-[var(--p-soluk)]">&quot;Şunun için uygulama yapmak istiyorum&quot; de. Peri piyasayı, rakipleri, dünyadaki en iyi örnekleri, teknolojiyi araştırır; özellikler, ekranlar, mimari, yol haritası ve Claude için başlangıç talimatıyla tam dosya hazırlar.</p>
      <textarea
        id="proje-istek"
        value={metin}
        onChange={(e) => setMetin(e.target.value)}
        maxLength={300}
        rows={3}
        placeholder="Örn: Mobilya fabrikası (kuruyemiş dükkânı ve ev mobilyası yapıyor) için müşteriye 3D tasarım + teklif + sipariş takibi sunan satış uygulaması"
        className="peri-girdi mt-3 !py-2.5"
      />
      <button type="submit" disabled={bekliyor || metin.trim().length < 10} className="peri-dugme peri-dugme-ana mt-2 disabled:opacity-50">
        {bekliyor ? "…" : "Proje dosyası hazırla"}
      </button>
      {mesaj && <p className="mt-2 text-[13px] text-[var(--p-soluk)]">{mesaj}</p>}
    </form>
  );
}
