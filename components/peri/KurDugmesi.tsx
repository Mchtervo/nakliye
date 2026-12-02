"use client";

import { useEffect, useState } from "react";

type KurOlay = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/**
 * İlham Perisi'ni ayrı uygulama olarak kurdurur.
 * - Kendi adresinde (peri.<alan>) tarayıcıdaysa: Chrome'un kurulum penceresi (ya da elle adımlar).
 * - Nakliye uygulamasının içinden / ana adresten açıldıysa: kurulum orada olmaz → Peri'nin kendi
 *   adresini tarayıcıda açan düğme.
 */
export default function KurDugmesi() {
  const [olay, setOlay] = useState<KurOlay | null>(null);
  const [durum, setDurum] = useState<{ standalone: boolean; periAdres: boolean; ios: boolean; host: string } | null>(null);
  const [yardim, setYardim] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      const host = window.location.hostname;
      setDurum({
        standalone: window.matchMedia("(display-mode: standalone)").matches,
        periAdres: host.startsWith("peri."),
        ios: /iPhone|iPad|iPod/i.test(navigator.userAgent),
        host,
      });
    }, 0);
    // window.__ndKur KULLANILMAZ: Nakliye uygulamasının eski kurulum isteği kalıyordu
    const yakala = (e: Event) => {
      e.preventDefault();
      setOlay(e as KurOlay);
    };
    const bitti = () => setDurum((d) => (d ? { ...d, standalone: true } : d));
    window.addEventListener("beforeinstallprompt", yakala);
    window.addEventListener("appinstalled", bitti);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", yakala);
      window.removeEventListener("appinstalled", bitti);
    };
  }, []);

  if (!durum) return null;
  // Zaten İlham Perisi uygulamasının içindeyiz
  if (durum.standalone && durum.periAdres) return null;

  // Nakliye uygulamasının içinden ya da ana adresten: Peri'nin kendi adresini tarayıcıda aç
  if (!durum.periAdres) {
    const hedef = `https://peri.${durum.host}/peri`;
    return (
      <a
        href={hedef}
        target="_blank"
        rel="noopener"
        className="inline-block rounded-full bg-[#fde68a] px-4 py-2 text-[13.5px] font-extrabold text-[#1e1b4b] shadow"
      >
        📲 İlham Perisi&apos;ni ayrı uygulama olarak kur
      </a>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          if (olay) {
            await olay.prompt();
            setOlay(null);
          } else setYardim((y) => !y);
        }}
        className="rounded-full bg-[#fde68a] px-4 py-2 text-[13.5px] font-extrabold text-[#1e1b4b] shadow"
      >
        ⬇️ Masaüstüne / ana ekrana ekle
      </button>
      {(yardim || (!olay && durum.ios)) && (
        <p className="mt-2 max-w-md rounded-xl bg-white/15 px-3 py-2 text-[12.5px] leading-relaxed text-[#e0e7ff]">
          {durum.ios
            ? "iPhone/iPad: Safari'de alttaki Paylaş düğmesi → \"Ana Ekrana Ekle\"."
            : "Android: Chrome ⋮ menü → \"Ana ekrana ekle\" → \"Yükle\". Bilgisayar: adres çubuğundaki ⊕ simgesi ya da ⋮ → \"Yayınla, kaydet ve paylaş\" → \"Sayfayı uygulama olarak yükle\"."}
        </p>
      )}
    </div>
  );
}
