"use client";

import { AnimatePresence, m } from "motion/react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { hatModuAyarla, yonleriKaydet } from "@/app/ai-actions";

/**
 * "Ne tarafa yük arıyoruz" — istediğin kadar il/ilçe. Gerede yazılırsa
 * Bolu olarak eklenir; her il 60 km çevresiyle birlikte aranır.
 */
export default function YonSecici({
  yonler,
  iller,
  cevreler,
  tema = "koyu",
  hatModu = false,
  konum = null,
}: {
  /** Ankara ⇄ İstanbul hat modu açık mı (yön konuma göre otomatik) */
  hatModu?: boolean;
  konum?: string | null;
  /** "acik": ana sayfanın açık tasarımı (çipler + yuvarlak ekle düğmesi) */
  tema?: "koyu" | "acik";
  yonler: string[];
  iller: readonly string[];
  /** il → çevresindeki iller (bilgi satırı için) */
  cevreler: Record<string, string[]>;
}) {
  const router = useRouter();
  const [liste, setListe] = useState(yonler);
  const [yazi, setYazi] = useState("");
  const [hata, setHata] = useState<string | null>(null);
  const [bekliyor, baslat] = useTransition();

  function kaydet(yeni: string[], eklenen?: string) {
    setHata(null);
    baslat(async () => {
      const kayitli = await yonleriKaydet(yeni);
      if (eklenen && kayitli.length === liste.length) {
        setHata(`"${eklenen}" zaten listedeki bir ilin içinde (Adapazarı = Sakarya, Gerede = Bolu, Gebze = Kocaeli) ya da tanınmadı.`);
      } else {
        setYazi("");
      }
      setListe(kayitli);
      router.refresh();
    });
  }

  function ekle() {
    const y = yazi.trim();
    if (!y) return;
    kaydet([...liste, y], y);
  }

  // Yazdıkça eşleşen iller (Türkçe harf duyarsız), en fazla 6
  const kucuk = (s: string) => s.toLocaleLowerCase("tr-TR");
  const aranan = kucuk(yazi.trim());
  const oneriler = aranan
    ? iller.filter((il) => kucuk(il).startsWith(aranan) && !liste.includes(il) && kucuk(il) !== aranan).slice(0, 6)
    : [];

  const cevre = liste.flatMap((il) => cevreler[il] ?? []).filter((x) => !liste.includes(x));

  function hatDegistir(acik: boolean) {
    setHata(null);
    baslat(async () => {
      await hatModuAyarla(acik);
      router.refresh();
    });
  }

  const hatKutusu = (
    <div className={tema === "acik" ? "mb-3 rounded-2xl border border-[#c7cffd]/40 p-3" : "mb-2 rounded-xl border border-white/12 p-3"}>
      <div className="flex items-center justify-between gap-2">
        <p className={tema === "acik" ? "text-[14px] font-extrabold" : "text-sm font-semibold text-paper"}>
          🛣️ Ankara ⇄ İstanbul hattı
        </p>
        <button
          type="button"
          disabled={bekliyor}
          onClick={() => hatDegistir(!hatModu)}
          aria-pressed={hatModu}
          className={hatModu ? "ana-cip !bg-[#16a34a] !text-white" : "ana-cip"}
        >
          {bekliyor ? "…" : hatModu ? "Açık" : "Kapalı"}
        </button>
      </div>
      <p className={tema === "acik" ? "mt-1 text-[11.5px] leading-snug text-[var(--a-ikincil)]" : "mt-1 text-xs text-fog"}>
        {hatModu
          ? `${konum ?? "Bulunduğun yer"} çıkışlı, hattaki şu şehirlere giden yükler gelir: ${yonler.join(", ")}. Konumunu değiştirince yön kendiliğinden döner.`
          : "Açınca bulunduğun şehirden Ankara–Bolu (Gerede)–Düzce–Sakarya–Gebze–İstanbul hattındaki öbür şehirlere giden yükler gelir; yön seçmene gerek kalmaz."}
      </p>
    </div>
  );

  if (hatModu) {
    return (
      <div>
        {hatKutusu}
        {hata && <p role="alert" className="mt-2 text-sm font-semibold text-[#dc2626]">{hata}</p>}
      </div>
    );
  }

  if (tema === "acik") {
    return (
      <div>
        {hatKutusu}
        <p className="text-[15.5px] font-extrabold tracking-[-0.01em]">Ne tarafa yük arıyorsun?</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ekle();
          }}
          className="mt-3 flex items-center gap-2"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            <AnimatePresence initial={false}>
              {liste.map((il) => (
                <m.span
                  key={il}
                  layout
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                  className="ana-cip"
                >
                  {il}
                  <button
                    type="button"
                    disabled={bekliyor}
                    onClick={() => kaydet(liste.filter((x) => x !== il))}
                    aria-label={`${il} çıkar`}
                    className="ana-cip-x"
                  >
                    ✕
                  </button>
                </m.span>
              ))}
            </AnimatePresence>
            <input
              value={yazi}
              onChange={(e) => setYazi(e.target.value)}
              type="text"
              inputMode="text"
              placeholder="Şehir ekle"
              aria-label="Şehir ekle"
              className="ana-alan !min-h-[2.15rem] w-0 min-w-[4.6rem] flex-1 !rounded-full !px-3 !py-1.5 !text-[15px]"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="words"
              enterKeyHint="done"
            />
          </div>
          <button
            type="submit"
            disabled={bekliyor || !yazi.trim()}
            aria-label="Şehri ekle"
            className="ana-arti"
          >
            {bekliyor ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : "+"}
          </button>
        </form>
        {oneriler.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {oneriler.map((il) => (
              <button key={il} type="button" disabled={bekliyor} onClick={() => kaydet([...liste, il], il)} className="ana-cip ana-cip-oneri">
                + {il}
              </button>
            ))}
          </div>
        )}
        {hata && <p role="alert" className="mt-2 text-sm font-semibold text-[#dc2626]">{hata}</p>}
        <p className="mt-2 text-[11.5px] leading-snug text-[var(--a-ikincil)]">
          {liste.length === 0
            ? "Boş: her yöne giden yükler gelir."
            : `Sadece bu şehirlere${cevre.length ? ` (ve yakını: ${[...new Set(cevre)].join(", ")})` : ""} giden yükler gelir.`}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {hatKutusu}
      <p className="text-sm font-semibold text-paper">Ne tarafa yük arıyorsun?</p>
      {liste.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {liste.map((il) => (
            <span key={il} className="inline-flex items-center gap-1 rounded-full bg-amber/15 py-1 pl-3 pr-1 text-sm text-paper">
              {il}
              <button
                type="button"
                disabled={bekliyor}
                onClick={() => kaydet(liste.filter((x) => x !== il))}
                aria-label={`${il} çıkar`}
                className="flex h-6 w-6 items-center justify-center rounded-full text-fog hover:bg-white/10 hover:text-paper"
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ekle();
        }}
        className="flex gap-2"
      >
        {/* datalist yok: iPad Safari'de klavye yerine liste açıyordu */}
        <input
          value={yazi}
          onChange={(e) => setYazi(e.target.value)}
          type="text"
          inputMode="text"
          placeholder={liste.length ? "Bir şehir daha ekle" : "Bolu, Gerede, İstanbul…"}
          className="alan min-w-0 flex-1"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="words"
          enterKeyHint="done"
        />
        <button type="submit" disabled={bekliyor || !yazi.trim()} className="btn btn-amber shrink-0 !px-4 disabled:opacity-50">
          Ekle
        </button>
      </form>
      {oneriler.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {oneriler.map((il) => (
            <button
              key={il}
              type="button"
              disabled={bekliyor}
              onClick={() => kaydet([...liste, il], il)}
              className="rounded-full border border-white/12 px-3 py-1 text-sm text-paper active:scale-95"
            >
              + {il}
            </button>
          ))}
        </div>
      )}
      {hata && <p className="text-sm font-semibold text-ember">{hata}</p>}
      <p className="text-xs text-fog">
        {liste.length === 0
          ? "Boş: her yöne giden yükler gelir."
          : `Sadece bu şehirlere${cevre.length ? ` (ve yakını: ${[...new Set(cevre)].join(", ")})` : ""} giden yükler gelir.`}
      </p>
    </div>
  );
}
