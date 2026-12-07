"use client";

import { useState, useTransition } from "react";
import { radarKarar, radarTara } from "@/app/peri/actions";

type Karar = "yap" | "var" | "gerekyok";

/** Radar maddesinin altı: Yapalım / Bizde var / Gerek yok + Claude'a hazır iş emri kopyala. */
export function RadarKarar({ proje, id, karar, isEmri }: { proje: string; id: string; karar: Karar | null; isEmri: string }) {
  const [secili, setSecili] = useState<Karar | null>(karar);
  const [bekliyor, basla] = useTransition();
  const [kopyalandi, setKopyalandi] = useState(false);
  const [elle, setElle] = useState(false);

  const sec = (k: Karar) =>
    basla(async () => {
      setSecili((s) => (s === k ? null : k));
      setSecili((await radarKarar(proje, id, k)) as Karar | null);
    });

  const dugme = (k: Karar, yazi: string, renk: string) => (
    <button
      type="button"
      disabled={bekliyor}
      onClick={() => sec(k)}
      aria-pressed={secili === k}
      className="peri-dugme peri-dugme-ikincil !min-h-10 !px-3 !text-[13px] disabled:opacity-60"
      style={secili === k ? { background: renk, borderColor: renk, color: "#fff" } : undefined}
    >
      {yazi}
    </button>
  );

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--p-cizgi)] pt-3">
      {dugme("yap", "Yapalım", "#f59e0b")}
      {dugme("var", "Bizde var", "#16a34a")}
      {dugme("gerekyok", "Gerek yok", "#6b7280")}
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(isEmri);
            setKopyalandi(true);
            setTimeout(() => setKopyalandi(false), 2500);
          } catch {
            setElle(true); // pano izni yok → metni seçili göster
          }
        }}
        className="peri-dugme peri-dugme-ana !min-h-10 !px-3 !text-[13px] sm:ml-auto"
      >
        {kopyalandi ? "Kopyalandı — Claude'a yapıştır" : "Claude'a iş olarak ver"}
      </button>
      {elle && (
        <textarea readOnly value={isEmri} rows={6} className="peri-girdi w-full !h-auto text-[13px]" onFocus={(e) => e.currentTarget.select()} autoFocus />
      )}
    </div>
  );
}

/** "Şimdi tara": bu alanı sıraya koyar (5 dk içinde başlar, 20-40 dk sürer). */
export function RadarTara({ proje, alan, ad, sirada }: { proje: string; alan: string; ad: string; sirada: boolean }) {
  const [mesaj, setMesaj] = useState(sirada ? "Sırada — birkaç dakikada başlar, 20-40 dakika sürer." : "");
  const [bekliyor, basla] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={bekliyor || Boolean(mesaj)}
        onClick={() =>
          basla(async () => {
            const r = await radarTara(proje, alan);
            setMesaj(r.ok ? "Sıraya girdi — birkaç dakikada başlar, 20-40 dakika sürer. Bitince bildirim gelir." : `⚠️ ${r.hata}`);
          })
        }
        className="peri-dugme peri-dugme-ikincil !min-h-10 !text-[13px] disabled:opacity-60"
      >
        {bekliyor ? "…" : `${ad} — şimdi tara`}
      </button>
      {mesaj && <span className="text-[12.5px] text-[var(--p-soluk)]">{mesaj}</span>}
    </div>
  );
}
