"use client";

import { AnimatePresence, m } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { firmaTopluSil } from "@/app/firma-actions";
import { uygulamayiGuncelle } from "@/components/Guncelleme";
import FirmaAvatar from "@/components/kasa/FirmaAvatar";
import FirmaDuzenle from "@/components/kasa/FirmaDuzenle";
import { tlYazKisa } from "@/lib/para";

export type CariSatir = {
  id: number;
  ad: string;
  anlasilan: number;
  odenen: number;
  kalan: number;
  yukSayisi: number;
  acikYuk: number;
};

const kucuk = (s: string) => s.toLocaleLowerCase("tr-TR");

/** Cari listesi: Tümü / Açık hesaplar, firma araması, düzenle/birleştir ve boş firmaları toplu sil. */
export default function CariListe({ cariler }: { cariler: CariSatir[] }) {
  const router = useRouter();
  const [sadeceAcik, setSadeceAcik] = useState(false);
  const [ara, setAra] = useState("");
  const [secimModu, setSecimModu] = useState(false);
  const [secili, setSecili] = useState<Set<number>>(() => new Set());
  const [mesaj, setMesaj] = useState<{ tur: "ok" | "hata"; yazi: string } | null>(null);
  const [siliniyor, silBaslat] = useTransition();

  const gorunen = cariler.filter((c) => (!sadeceAcik || c.kalan > 0) && (!ara.trim() || kucuk(c.ad).includes(kucuk(ara.trim()))));
  const bosSayi = cariler.filter((c) => c.yukSayisi === 0).length;
  const gorunenBosIdler = gorunen.filter((c) => c.yukSayisi === 0).map((c) => c.id);
  const hepsiSecili = gorunenBosIdler.length > 0 && gorunenBosIdler.every((id) => secili.has(id));

  function secimKapat() {
    setSecimModu(false);
    setSecili(new Set());
  }

  function dokun(id: number) {
    setMesaj(null);
    setSecili((eski) => {
      const yeni = new Set(eski);
      if (yeni.has(id)) yeni.delete(id);
      else yeni.add(id);
      return yeni;
    });
  }

  function topluSil() {
    const idler = [...secili];
    if (idler.length === 0) return;
    if (!confirm(`${idler.length} boş firma kalıcı olarak silinsin mi?`)) return;
    setMesaj(null);
    silBaslat(async () => {
      try {
        const r = await firmaTopluSil(idler);
        if (r.hata) setMesaj({ tur: "hata", yazi: r.hata });
        else {
          setMesaj({ tur: "ok", yazi: `${r.silinen} boş firma silindi.` });
          secimKapat();
          router.refresh();
        }
      } catch (e) {
        const m = e instanceof Error ? e.message : String(e || "");
        if (/Server Action|deployment|Failed to fetch/i.test(m)) {
          setMesaj({ tur: "hata", yazi: "Uygulama güncellendi, sayfa yenileniyor…" });
          void uygulamayiGuncelle();
          return;
        }
        setMesaj({ tur: "hata", yazi: "Firmalar silinemedi. Sayfayı yenileyip tekrar dene." });
      }
    });
  }

  return (
    <div className={secimModu ? "pb-24" : ""}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="sf-segment !w-fit" role="group" aria-label="Cari süzgeci">
          {(
            [
              [false, "Tümü"],
              [true, "Açık hesaplar"],
            ] as const
          ).map(([deger, ad]) => {
            const seciliSeg = sadeceAcik === deger;
            return (
              <button key={ad} type="button" aria-pressed={seciliSeg} onClick={() => setSadeceAcik(deger)} className={`sf-segment-oge relative whitespace-nowrap !px-4 ${seciliSeg ? "!text-[#3730a3]" : ""}`}>
                {seciliSeg && <m.span layoutId="cari-suz" className="absolute inset-0 rounded-full bg-white shadow-[0_6px_14px_-8px_rgba(28,38,110,0.45)]" transition={{ type: "spring", stiffness: 520, damping: 42 }} aria-hidden />}
                <span className="relative">{ad}</span>
              </button>
            );
          })}
        </div>

        {bosSayi > 0 && (
          <button
            type="button"
            onClick={() => (secimModu ? secimKapat() : (setMesaj(null), setSecimModu(true)))}
            className={`rounded-full px-3.5 py-2 text-[13px] font-bold shadow-[var(--a-golge)] ${
              secimModu ? "bg-[#eef0ff] text-[#3730a3]" : "bg-white text-[#dc2626]"
            }`}
          >
            {secimModu ? "Vazgeç" : `Seç · sil (${bosSayi})`}
          </button>
        )}
      </div>

      {mesaj && (
        <p
          role="status"
          className={`mt-3 rounded-2xl px-4 py-2.5 text-[13.5px] font-bold ${
            mesaj.tur === "ok" ? "bg-[#dcfce7] text-[#166534]" : "bg-[#fee2e2] text-[#b91c1c]"
          }`}
        >
          {mesaj.yazi}
        </p>
      )}

      {secimModu && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#c7cffd] bg-[#eef0ff] px-3.5 py-2.5">
          <span className="text-[13px] font-bold text-[#3730a3]">Silmek istediğin boş firmalara dokun</span>
          {gorunenBosIdler.length > 0 && (
            <button
              type="button"
              onClick={() => setSecili(hepsiSecili ? new Set() : new Set(gorunenBosIdler))}
              className="rounded-full bg-white px-3 py-1.5 text-[12.5px] font-bold text-[#3730a3] shadow-sm"
            >
              {hepsiSecili ? "Seçimi kaldır" : `Tüm boşları seç (${gorunenBosIdler.length})`}
            </button>
          )}
        </div>
      )}

      <div className="sf-alan mt-3">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5 shrink-0 text-[#4f46e5]" aria-hidden>
          <circle cx="11" cy="11" r="6.5" />
          <path d="M20 20l-4-4" />
        </svg>
        <input value={ara} onChange={(e) => setAra(e.target.value)} type="search" placeholder="Firma ara" aria-label="Firma ara" className="sf-girdi" />
      </div>

      {cariler.length === 0 ? (
        <div className="mt-3 rounded-[1.4rem] bg-white px-5 py-8 text-center text-[14.5px] text-[#3b4262] shadow-[var(--a-golge)]">
          Henüz firma yok. İlk seferi yazınca cari oluşur.
        </div>
      ) : (
        <ul className="mt-3 space-y-2.5">
          <AnimatePresence initial={false}>
            {gorunen.map((c) => {
              const bos = c.yukSayisi === 0;
              const buSecili = secili.has(c.id);
              if (secimModu) {
                return (
                  <m.li key={c.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                    <button
                      type="button"
                      onClick={() =>
                        bos
                          ? dokun(c.id)
                          : setMesaj({ tur: "hata", yazi: `"${c.ad}" firmasında ${c.yukSayisi} sefer var — önce Düzenle'den başka firmaya aktar.` })
                      }
                      className={`flex w-full items-center gap-3 rounded-[1.35rem] p-3 text-left transition-all ${
                        !bos ? "bg-white/75 opacity-60 shadow-[var(--a-golge)]" : buSecili ? "bg-[#eef0ff] ring-2 ring-[#4f46e5] shadow-[var(--a-golge)]" : "bg-white shadow-[var(--a-golge)]"
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                          !bos ? "border-[#cbd5e1] bg-[#e2e8f0]" : buSecili ? "border-[#4f46e5] bg-[#4f46e5] text-white" : "border-[#cbd5e1] bg-white"
                        }`}
                      >
                        {bos && buSecili && (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
                            <path d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </span>
                      <FirmaAvatar id={c.id} ad={c.ad} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15.5px] font-extrabold">{c.ad}</span>
                        <span className="block text-[12.5px] text-[var(--a-ikincil)]">
                          {bos ? (buSecili ? "Silinmek üzere seçildi" : "0 sefer · dokunup seç") : `${c.yukSayisi} sefer · silinemez`}
                        </span>
                      </span>
                    </button>
                  </m.li>
                );
              }
              return (
                <m.li key={c.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="flex items-center gap-2">
                  <Link href={`/firmalar/${c.id}`} className="ks-cari min-w-0 flex-1">
                    <FirmaAvatar id={c.id} ad={c.ad} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15.5px] font-extrabold tracking-[-0.01em]">{c.ad}</span>
                      <span className="block text-[12.5px] text-[var(--a-ikincil)]">
                        {c.yukSayisi === 0
                          ? "0 sefer · boş"
                          : c.acikYuk > 0
                            ? `${c.yukSayisi} sefer · ${c.acikYuk} açık`
                            : `${c.yukSayisi} sefer · hepsi ödendi`}
                      </span>
                    </span>
                    <span className={`shrink-0 text-[16px] font-extrabold tabular-nums ${c.kalan > 0 ? "" : "text-[#15803d]"}`}>{c.kalan > 0 ? tlYazKisa(c.kalan) : "Tamam"}</span>
                    <span className="shrink-0 text-[20px] leading-none text-[var(--a-ikincil)]" aria-hidden>
                      ›
                    </span>
                  </Link>
                  <FirmaDuzenle
                    hap
                    firma={{ id: c.id, ad: c.ad, yukSayisi: c.yukSayisi }}
                    digerFirmalar={cariler.map((x) => ({ id: x.id, ad: x.ad, yukSayisi: x.yukSayisi }))}
                  />
                </m.li>
              );
            })}
          </AnimatePresence>
          {gorunen.length === 0 && <li className="px-2 py-6 text-center text-[14px] text-[var(--a-ikincil)]">Bu aramaya uyan firma yok.</li>}
        </ul>
      )}

      <AnimatePresence>
        {secimModu && (
          <m.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 36 }}
            className="fixed inset-x-3 bottom-[5.4rem] z-40 mx-auto max-w-[40rem] md:bottom-5"
          >
            <div className="flex items-center justify-between gap-3 rounded-full border border-[#e2e8f0] bg-white/95 px-4 py-2.5 shadow-[0_14px_36px_-10px_rgba(14,21,52,0.35)] backdrop-blur-md">
              <span className="pl-1 text-[14px] font-extrabold text-[var(--a-murekkep)] tabular-nums">
                {secili.size > 0 ? `${secili.size} firma seçildi` : "Boş firmalara dokun"}
              </span>
              <button
                type="button"
                disabled={secili.size === 0 || siliniyor}
                onClick={topluSil}
                className="rounded-full bg-[#dc2626] px-5 py-2.5 text-[14px] font-extrabold text-white shadow-sm disabled:opacity-40"
              >
                {siliniyor ? "Siliniyor…" : secili.size > 0 ? `Sil (${secili.size})` : "Sil"}
              </button>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
