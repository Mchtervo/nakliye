"use client";

import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, m } from "motion/react";
import { useState } from "react";
import BildirimZili from "@/components/BildirimZili";
import { HareketKok } from "@/components/ana/Hareket";
import { anaYazi } from "@/components/ana/yazi";
import FirmaAvatar from "@/components/kasa/FirmaAvatar";
import FirmaDuzenle, { YeniFirmaEkle } from "@/components/kasa/FirmaDuzenle";
import { tlYazKisa } from "@/lib/para";

export type FirmaListeSatir = {
  id: number;
  ad: string;
  telefon: string | null;
  vergiNo: string | null;
  yukSayisi: number;
  acikYuk: number;
  anlasilan: number;
  kalan: number;
};

type Suzgec = "tumu" | "seferli" | "bos" | "acik";

const kucuk = (s: string) => s.toLocaleLowerCase("tr-TR");

/** Firmalarım sayfası: her firmanın sefer sayısı, seferlerini gör, yeni firma ekle, düzenle / birleştir / sil. */
export default function FirmalarGorunum({ firmalar }: { firmalar: FirmaListeSatir[] }) {
  const [suz, setSuz] = useState<Suzgec>("tumu");
  const [ara, setAra] = useState("");

  const toplamSefer = firmalar.reduce((t, f) => t + f.yukSayisi, 0);
  const bosSayi = firmalar.filter((f) => f.yukSayisi === 0).length;
  const acikSayi = firmalar.filter((f) => f.kalan > 0).length;

  const gorunen = firmalar.filter((f) => {
    if (suz === "seferli" && f.yukSayisi === 0) return false;
    if (suz === "bos" && f.yukSayisi > 0) return false;
    if (suz === "acik" && f.kalan <= 0) return false;
    if (ara.trim() && !kucuk(f.ad).includes(kucuk(ara.trim()))) return false;
    return true;
  });

  const digerListe = firmalar.map((x) => ({ id: x.id, ad: x.ad, yukSayisi: x.yukSayisi }));

  return (
    <div className={`ana ${anaYazi.variable}`}>
      <HareketKok>
        <header className="ana-ust ks-ust">
          <div className="ana-ust-zemin" aria-hidden />
          <div className="ana-ic relative">
            <div className="ana-gir flex items-center justify-between gap-3 pt-3">
              <div className="flex min-w-0 items-center gap-2">
                <Image src="/ana/logo-2.png" alt="" width={40} height={36} className="h-9 w-10 shrink-0" />
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-[16px] font-extrabold tracking-[-0.02em] text-white">Nakliye Defteri</p>
                  <p className="text-[12px] font-semibold text-[#9fb0ff]">Sefer yaptığın firmalar</p>
                </div>
              </div>
              <BildirimZili tema="cam" />
            </div>

            <div className="ana-gir mt-4 pb-2" style={{ animationDelay: "40ms" }}>
              <h1 className="text-[1.85rem] font-extrabold leading-tight tracking-[-0.03em] text-white">Firmalarım</h1>
              <p className="mt-0.5 text-[13.5px] text-[#c7cffd]">
                Firmaya dokunup seferlerini gör; Düzenle ile adını değiştir, başka firmaya aktar veya boşları sil.
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-[12.5px] font-bold">
                <span className="rounded-full bg-white/15 px-3 py-1 text-white tabular-nums">
                  {firmalar.length} firma
                </span>
                <span className="rounded-full bg-white/15 px-3 py-1 text-white tabular-nums">
                  {toplamSefer} toplam sefer
                </span>
                {bosSayi > 0 && (
                  <span className="rounded-full bg-[#fef3c7]/95 px-3 py-1 text-[#92400e] tabular-nums">
                    {bosSayi} boş (0 sefer)
                  </span>
                )}
              </div>
            </div>
          </div>
        </header>

        <div className="ana-ic relative z-10 pb-8">
          <div className="ana-gir -mt-6 grid grid-cols-2 gap-2.5" style={{ animationDelay: "90ms" }}>
            <YeniFirmaEkle />
            <Link href="/yukler/yeni" className="sf-beyaz-dugme">
              <span className="text-[1.2rem] leading-none text-[#4f46e5]" aria-hidden>
                +
              </span>
              Yeni sefer
            </Link>
          </div>

          <div className="ana-gir mt-4 space-y-3" style={{ animationDelay: "120ms" }}>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Firma süzgeci">
              {(
                [
                  ["tumu", `Tümü (${firmalar.length})`],
                  ["seferli", `Seferi olan (${firmalar.length - bosSayi})`],
                  ["bos", `Boş (${bosSayi})`],
                  ["acik", `Açık hesap (${acikSayi})`],
                ] as const
              ).map(([kod, etiket]) => {
                const secili = suz === kod;
                return (
                  <button
                    key={kod}
                    type="button"
                    aria-pressed={secili}
                    onClick={() => setSuz(kod)}
                    className={`rounded-full px-3.5 py-2 text-[13px] font-bold transition-colors ${
                      secili
                        ? "bg-[#3730a3] text-white shadow-sm"
                        : "bg-white text-[#4b5375] shadow-[var(--a-golge)]"
                    }`}
                  >
                    {etiket}
                  </button>
                );
              })}
            </div>

            <div className="sf-alan">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5 shrink-0 text-[#4f46e5]" aria-hidden>
                <circle cx="11" cy="11" r="6.5" />
                <path d="M20 20l-4-4" />
              </svg>
              <input
                value={ara}
                onChange={(e) => setAra(e.target.value)}
                type="search"
                placeholder="Firma ara…"
                aria-label="Firma ara"
                className="sf-girdi"
              />
            </div>

            {firmalar.length === 0 ? (
              <div className="rounded-[1.4rem] bg-white px-5 py-8 text-center text-[14.5px] text-[#3b4262] shadow-[var(--a-golge)]">
                Henüz kayıtlı firma yok. Yukarıdan &quot;Yeni firma ekle&quot; ya da &quot;Yeni sefer&quot; ile ekleyebilirsin.
              </div>
            ) : (
              <ul className="space-y-2.5">
                <AnimatePresence initial={false}>
                  {gorunen.map((f) => (
                    <m.li
                      key={f.id}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16 }}
                      className="flex items-center gap-2 rounded-[1.35rem] bg-white p-2.5 pr-3 shadow-[var(--a-golge)]"
                    >
                      <Link href={`/firmalar/${f.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                        <FirmaAvatar id={f.id} ad={f.ad} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15.5px] font-extrabold tracking-[-0.01em] text-[var(--a-murekkep)]">
                            {f.ad}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] font-semibold text-[var(--a-ikincil)]">
                            <span
                              className={
                                f.yukSayisi === 0
                                  ? "rounded-full bg-[#fef3c7] px-2 py-0.5 text-[11.5px] font-bold text-[#92400e]"
                                  : "rounded-full bg-[#eef0ff] px-2 py-0.5 text-[11.5px] font-bold text-[#3730a3]"
                              }
                            >
                              {f.yukSayisi} sefer
                            </span>
                            {f.yukSayisi > 0 && (
                              <span>
                                {f.kalan > 0 ? `Alacak ${tlYazKisa(f.kalan)}` : "Hepsi ödendi"}
                              </span>
                            )}
                          </span>
                        </span>
                      </Link>
                      <FirmaDuzenle
                        hap
                        firma={{
                          id: f.id,
                          ad: f.ad,
                          telefon: f.telefon,
                          vergiNo: f.vergiNo,
                          yukSayisi: f.yukSayisi,
                        }}
                        digerFirmalar={digerListe}
                      />
                    </m.li>
                  ))}
                </AnimatePresence>
                {gorunen.length === 0 && (
                  <li className="rounded-[1.4rem] bg-white px-4 py-7 text-center text-[14px] text-[var(--a-ikincil)] shadow-[var(--a-golge)]">
                    Bu süzgece uyan firma yok.
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>
      </HareketKok>
    </div>
  );
}
