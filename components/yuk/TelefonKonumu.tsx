"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TELEFON_KONUM_CEREZI } from "@/lib/telefonKonum";

/** Uygulama arka plandan dönünce en erken bu kadar sonra yeniden bakılır */
const TEKRAR_MS = 5 * 60 * 1000;
const CEREZ_SN = 3 * 60 * 60;

/**
 * Yük Bul açılınca telefonun bulunduğu ili bulur; o ilin yükleri listede öne geçer.
 * Koordinat telefondan çıkmaz: yalnız il adı çereze yazılır. Kayıtlı araç konumu
 * (bildirimler ona bakar) değişmez.
 */
export default function TelefonKonumu({ il }: { il: string | null }) {
  const router = useRouter();
  const simdikiIl = useRef(il);
  const sonBakis = useRef(0);
  const [izinYok, setIzinYok] = useState(false);

  useEffect(() => {
    simdikiIl.current = il;
  }, [il]);

  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    let kapandi = false;

    const bak = () => {
      if (document.visibilityState !== "visible" || Date.now() - sonBakis.current < TEKRAR_MS) return;
      sonBakis.current = Date.now();
      navigator.geolocation.getCurrentPosition(
        async ({ coords }) => {
          const { enYakinIl } = await import("@/lib/yakinlik");
          const bulunan = enYakinIl(coords.latitude, coords.longitude);
          if (kapandi || !bulunan) return;
          setIzinYok(false);
          document.cookie = `${TELEFON_KONUM_CEREZI}=${encodeURIComponent(bulunan)}; path=/; max-age=${CEREZ_SN}; samesite=lax; secure`;
          if (bulunan !== simdikiIl.current) router.refresh();
        },
        (hata) => {
          if (!kapandi && hata.code === hata.PERMISSION_DENIED) setIzinYok(true);
        },
        { enableHighAccuracy: false, maximumAge: TEKRAR_MS, timeout: 15000 }
      );
    };

    bak();
    document.addEventListener("visibilitychange", bak);
    return () => {
      kapandi = true;
      document.removeEventListener("visibilitychange", bak);
    };
  }, [router]);

  if (!izinYok) return null;
  return (
    <p className="px-1 text-[12.5px] text-[var(--a-ikincil)]">
      Telefonun konum izni kapalı; sıralama kayıtlı araç konumuna göre. Bulunduğun şehir öne gelsin istersen bu site için konum iznini aç.
    </p>
  );
}
