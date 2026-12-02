"use client";

import { useState, useTransition } from "react";
import { fikreOyVer } from "@/app/peri/actions";
import type { IlhamOy } from "@/lib/ilham";

/** Fikir kartının altı: 👍 / 👎 / 🚀 Yapalım + Claude'a hazır iş emri kopyala. */
export default function FikirIslemleri({ id, oy, isEmri }: { id: string; oy: IlhamOy | null; isEmri: string }) {
  const [secili, setSecili] = useState<IlhamOy | null>(oy);
  const [bekliyor, basla] = useTransition();
  const [kopyalandi, setKopyalandi] = useState(false);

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
      className="rounded-full px-3 py-1.5 text-[12.5px] font-extrabold transition disabled:opacity-60"
      style={secili === o ? { background: renk, color: "#fff" } : { background: "#eef1fd", color: "#3b4262" }}
    >
      {yazi}
    </button>
  );

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#eef1fd] pt-3">
      {dugme("begen", "👍 Güzel", "#16a34a")}
      {dugme("begenme", "👎 Bana göre değil", "#6b7280")}
      {dugme("yap", "🚀 Yapalım", "#f59e0b")}
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(isEmri);
            setKopyalandi(true);
            setTimeout(() => setKopyalandi(false), 2500);
          } catch {
            /* izin yok */
          }
        }}
        className="ml-auto rounded-full bg-[#4f46e5] px-3.5 py-1.5 text-[12.5px] font-extrabold text-white"
      >
        {kopyalandi ? "✅ Kopyalandı — Claude'a yapıştır" : "📋 Claude'a ver"}
      </button>
    </div>
  );
}
