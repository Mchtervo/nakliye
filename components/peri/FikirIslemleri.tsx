"use client";

import { useState, useTransition } from "react";
import { fikreOyVer } from "@/app/peri/actions";
import type { IlhamOy } from "@/lib/ilham";

/** Fikir kartının altı: 👍 / 👎 / 🚀 Yapalım + Claude'a hazır iş emri kopyala. */
export default function FikirIslemleri({ id, oy, isEmri }: { id: string; oy: IlhamOy | null; isEmri: string }) {
  const [secili, setSecili] = useState<IlhamOy | null>(oy);
  const [bekliyor, basla] = useTransition();
  const [kopyalandi, setKopyalandi] = useState(false);
  const [elle, setElle] = useState(false);

  const oyla = (o: IlhamOy) =>
    basla(async () => {
      setSecili((s) => (s === o ? null : o));
      const r = await fikreOyVer(id, o);
      setSecili(r);
    });

  const dugme = (o: IlhamOy, yazi: string, renk: string) => (
    <button
      type="button"
      disabled={bekliyor}
      onClick={() => oyla(o)}
      className="peri-dugme peri-dugme-ikincil !text-[13.5px] disabled:opacity-60"
      style={secili === o ? { background: renk, borderColor: renk, color: "#fff" } : undefined}
    >
      {yazi}
    </button>
  );

  return (
    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--p-cizgi)] pt-4">
      {dugme("begen", "Güzel", "#16a34a")}
      {dugme("begenme", "Bana göre değil", "#6b7280")}
      {dugme("yap", "Yapalım", "#f59e0b")}
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(isEmri);
            setKopyalandi(true);
            setTimeout(() => setKopyalandi(false), 2500);
          } catch {
            setElle(true); // pano izni yok → metni seçili göster, elle kopyalasın
          }
        }}
        className="peri-dugme peri-dugme-ana sm:ml-auto"
      >
        {kopyalandi ? "Kopyalandı — Claude'a yapıştır" : "Claude'a iş olarak ver"}
      </button>
      {elle && (
        <div className="w-full">
          <p className="peri-etiket mb-1">Kopyalanamadı — metni seç ve kopyala</p>
          <textarea readOnly value={isEmri} rows={6} className="peri-girdi w-full !h-auto text-[13px]" onFocus={(e) => e.currentTarget.select()} autoFocus />
        </div>
      )}
    </div>
  );
}
