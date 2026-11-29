"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "motion/react";
import { useState, useTransition } from "react";
import { firmaTopluSil } from "@/app/firma-actions";
import { uygulamayiGuncelle } from "@/components/Guncelleme";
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

function SecimDairesi({ secili }: { secili: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
        secili
          ? "border-[#4f46e5] bg-[#4f46e5] text-white"
          : "border-[#cbd5e1] bg-white"
      }`}
    >
      {secili && (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
          <path d="M5 13l4 4L19 7" />
        </svg>
      )}
    </span>
  );
}

/** Firmalarım sayfası: her firmanın sefer sayısı, seferlerini gör, yeni firma ekle, düzenle / birleştir / iPhone tarzı toplu sil. */
export default function FirmalarGorunum({ firmalar }: { firmalar: FirmaListeSatir[] }) {
  const router = useRouter();
  const [suz, setSuz] = useState<Suzgec>("tumu");
  const [ara, setAra] = useState("");
  const [secimModu, setSecimModu] = useState(false);
  const [secili, setSecili] = useState<Set<number>>(() => new Set());
  const [mesaj, setMesaj] = useState<{ tur: "ok" | "hata"; yazi: string } | null>(null);
  const [siliniyor, silBaslat] = useTransition();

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

  const gorunenBosIdler = gorunen.filter((f) => f.yukSayisi === 0).map((f) => f.id);
  const hepsiSecili = gorunenBosIdler.length > 0 && gorunenBosIdler.every((id) => secili.has(id));
  const digerListe = firmalar.map((x) => ({ id: x.id, ad: x.ad, yukSayisi: x.yukSayisi }));

  function secimModuKapat() {
    setSecimModu(false);
    setSecili(new Set());
  }

  function satiraDokun(id: number) {
    setMesaj(null);
    setSecili((eski) => {
      const yeni = new Set(eski);
      if (yeni.has(id)) yeni.delete(id);
      else yeni.add(id);
      return yeni;
    });
  }

  function tumBoslariSecVeyaKaldir() {
    setMesaj(null);
    if (hepsiSecili) {
      setSecili(new Set());
    } else {
      setSecili(new Set(gorunenBosIdler));
    }
  }

  function secilenleriSil() {
    const idler = [...secili];
    if (idler.length === 0) return;
    if (!confirm(`${idler.length} boş firma kalıcı olarak silinsin mi?`)) return;
    setMesaj(null);
    silBaslat(async () => {
      try {
        const r = await firmaTopluSil(idler);
        if (r.hata) {
          setMesaj({ tur: "hata", yazi: r.hata });
        } else {
          setMesaj({ tur: "ok", yazi: `${r.silinen} boş firma silindi.` });
          setSecili(new Set());
          setSecimModu(false);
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
                Firmaya dokunup seferlerini gör; Düzenle ile adını değiştir, başka firmaya aktar veya boşları topluca sil.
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

        <div className={`ana-ic relative z-10 ${secimModu ? "pb-32" : "pb-8"}`}>
          <div className="ana-gir -mt-6 grid grid-cols-2 gap-2.5" style={{ animationDelay: "90ms" }}>
            <YeniFirmaEkle />
            {bosSayi > 0 ? (
              <button
                type="button"
                onClick={() => {
                  if (secimModu) {
                    secimModuKapat();
                  } else {
                    setMesaj(null);
                    setSecimModu(true);
                  }
                }}
                className={
                  secimModu
                    ? "sf-beyaz-dugme !border-[#4f46e5] !bg-[#eef0ff] !text-[#3730a3]"
                    : "sf-beyaz-dugme !text-[#dc2626]"
                }
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
                  {secimModu ? (
                    <path d="M6 6l12 12M18 6 6 18" />
                  ) : (
                    <>
                      <circle cx="12" cy="12" r="9" />
                      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
                    </>
                  )}
                </svg>
                {secimModu ? "Seçimi bitir" : `Seç · toplu sil (${bosSayi})`}
              </button>
            ) : (
              <Link href="/yukler/yeni" className="sf-beyaz-dugme">
                <span className="text-[1.2rem] leading-none text-[#4f46e5]" aria-hidden>
                  +
                </span>
                Yeni sefer
              </Link>
            )}
          </div>

          <div className="ana-gir mt-4 space-y-3" style={{ animationDelay: "120ms" }}>
            {mesaj && (
              <p
                role="status"
                className={`rounded-2xl px-4 py-2.5 text-[13.5px] font-bold ${
                  mesaj.tur === "ok"
                    ? "bg-[#dcfce7] text-[#166534]"
                    : "bg-[#fee2e2] text-[#b91c1c]"
                }`}
              >
                {mesaj.yazi}
              </p>
            )}

            {secimModu && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#c7cffd] bg-[#eef0ff] px-3.5 py-2.5">
                <p className="text-[13px] font-bold text-[#3730a3]">
                  Silmek istediğin boş firmalara dokun
                </p>
                <div className="flex items-center gap-2">
                  {gorunenBosIdler.length > 0 && (
                    <button
                      type="button"
                      onClick={tumBoslariSecVeyaKaldir}
                      className="rounded-full bg-white px-3 py-1.5 text-[12.5px] font-bold text-[#3730a3] shadow-sm"
                    >
                      {hepsiSecili ? "Seçimi kaldır" : `Tüm boşları seç (${gorunenBosIdler.length})`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={secimModuKapat}
                    className="rounded-full px-2.5 py-1.5 text-[12.5px] font-bold text-[#4b5375]"
                  >
                    Vazgeç
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Firma süzgeci">
              {(
                [
                  ["tumu", `Tümü (${firmalar.length})`],
                  ["bos", `Boş (${bosSayi})`],
                  ["seferli", `Seferi olan (${firmalar.length - bosSayi})`],
                  ["acik", `Açık hesap (${acikSayi})`],
                ] as const
              ).map(([kod, etiket]) => {
                const seciliSuz = suz === kod;
                return (
                  <button
                    key={kod}
                    type="button"
                    aria-pressed={seciliSuz}
                    onClick={() => setSuz(kod)}
                    className={`rounded-full px-3.5 py-2 text-[13px] font-bold transition-colors ${
                      seciliSuz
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
                  {gorunen.map((f) => {
                    const bos = f.yukSayisi === 0;
                    const buSecili = secili.has(f.id);

                    if (secimModu) {
                      return (
                        <m.li
                          key={f.id}
                          layout
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.16 }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (bos) {
                                satiraDokun(f.id);
                              } else {
                                setMesaj({
                                  tur: "hata",
                                  yazi: `"${f.ad}" firmasında ${f.yukSayisi} sefer kayıtlı — toplu silinemez. Önce Düzenle'den başka firmaya aktar.`,
                                });
                              }
                            }}
                            aria-pressed={bos ? buSecili : undefined}
                            className={`flex w-full items-center gap-3 rounded-[1.35rem] p-3 text-left transition-all ${
                              !bos
                                ? "bg-white/75 opacity-60 shadow-[var(--a-golge)]"
                                : buSecili
                                  ? "bg-[#eef0ff] ring-2 ring-[#4f46e5] shadow-[var(--a-golge)]"
                                  : "bg-white shadow-[var(--a-golge)]"
                            }`}
                          >
                            {bos ? (
                              <SecimDairesi secili={buSecili} />
                            ) : (
                              <span
                                aria-hidden
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e2e8f0] text-[12px] font-bold text-[#64748b]"
                              >
                                •
                              </span>
                            )}
                            <FirmaAvatar id={f.id} ad={f.ad} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15.5px] font-extrabold tracking-[-0.01em] text-[var(--a-murekkep)]">
                                {f.ad}
                              </span>
                              <span className="mt-0.5 block text-[12.5px] font-semibold text-[var(--a-ikincil)]">
                                {bos
                                  ? buSecili
                                    ? "Silinmek üzere seçildi"
                                    : "0 sefer · dokunup seç"
                                  : `${f.yukSayisi} sefer · seferi olan silinemez`}
                              </span>
                            </span>
                          </button>
                        </m.li>
                      );
                    }

                    return (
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
                                  bos
                                    ? "rounded-full bg-[#fef3c7] px-2 py-0.5 text-[11.5px] font-bold text-[#92400e]"
                                    : "rounded-full bg-[#eef0ff] px-2 py-0.5 text-[11.5px] font-bold text-[#3730a3]"
                                }
                              >
                                {f.yukSayisi} sefer
                              </span>
                              {!bos && (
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
                    );
                  })}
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

        {/* iPhone Fotoğraflar tarzı alt silme çubuğu */}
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
                  onClick={secilenleriSil}
                  className="rounded-full bg-[#dc2626] px-5 py-2.5 text-[14px] font-extrabold text-white shadow-sm disabled:opacity-40"
                >
                  {siliniyor ? "Siliniyor…" : secili.size > 0 ? `Sil (${secili.size})` : "Sil"}
                </button>
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </HareketKok>
    </div>
  );
}
