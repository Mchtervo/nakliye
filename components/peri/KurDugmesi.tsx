"use client";

import { useEffect, useState } from "react";

type KurOlay = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** "Masaüstüne / ana ekrana ekle" — İlham Perisi ayrı uygulama olarak kurulur. */
export default function KurDugmesi() {
  const [olay, setOlay] = useState<KurOlay | null>(null);
  const [kurulu, setKurulu] = useState(false);
  const [ios, setIos] = useState(false);
  const [yardim, setYardim] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      // window.__ndKur KULLANILMAZ: sayfa içi geçişte Nakliye uygulamasının eski kurulum isteği kalıyordu
      setKurulu(window.matchMedia("(display-mode: standalone)").matches);
      setIos(/iPhone|iPad|iPod/i.test(navigator.userAgent));
    }, 0);
    const yakala = (e: Event) => {
      e.preventDefault();
      setOlay(e as KurOlay);
    };
    const bitti = () => setKurulu(true);
    window.addEventListener("beforeinstallprompt", yakala);
    window.addEventListener("appinstalled", bitti);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", yakala);
      window.removeEventListener("appinstalled", bitti);
    };
  }, []);

  if (kurulu) return null;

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
      {yardim && (
        <p className="mt-2 max-w-md rounded-xl bg-white/15 px-3 py-2 text-[12.5px] leading-relaxed text-[#e0e7ff]">
          {ios
            ? "iPhone/iPad: Safari'de alttaki Paylaş düğmesi → \"Ana Ekrana Ekle\"."
            : "Bilgisayar (Chrome): sağ üstteki ⋮ menü → \"Yayınla, kaydet ve paylaş\" → \"Sayfayı uygulama olarak yükle…\" → adı \"İlham Perisi\" bırakıp Yükle. (Edge: ⋯ → Uygulamalar → \"Bu siteyi uygulama olarak yükle\".) Android: ⋮ menü → \"Ana ekrana ekle\"."}
        </p>
      )}
    </div>
  );
}
