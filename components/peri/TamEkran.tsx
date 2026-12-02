"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";

/**
 * İlham Perisi ayrı uygulama gibi görünsün: içerik ana menünün (dönüşümlü kapların) dışına,
 * doğrudan <body>'ye taşınır; yoksa `fixed` kap içinde kalıp görünmüyordu.
 * Kaydırma bu kabın içinde olduğu için sayfa değişince konumu biz ayarlarız:
 * fikir / dosya açılınca en üst; listeye dönünce kalınan yer.
 */
export default function TamEkran({ children, arkaPlan, metinRenk = "#ffffff" }: { children: ReactNode; arkaPlan: string; metinRenk?: string }) {
  const [hazir, setHazir] = useState(false);
  const kap = useRef<HTMLDivElement | null>(null);
  const sp = useSearchParams();
  const anahtar = sp.toString();

  useEffect(() => {
    const t = setTimeout(() => setHazir(true), 0);
    const onceki = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.body.style.overflow = onceki;
    };
  }, []);

  useEffect(() => {
    const el = kap.current;
    if (!el) return;
    const k = `peri-kaydir:${anahtar}`;
    const ayrinti = sp.has("f") || sp.has("d") || sp.has("w");
    let hedef = 0;
    if (!ayrinti) {
      try {
        hedef = Number(sessionStorage.getItem(k)) || 0;
      } catch {
        /* özel pencere */
      }
    }
    el.scrollTop = hedef;
    let bekle: ReturnType<typeof setTimeout> | undefined;
    const kaydet = () => {
      clearTimeout(bekle);
      bekle = setTimeout(() => {
        try {
          if (!ayrinti) sessionStorage.setItem(k, String(el.scrollTop));
        } catch {
          /* geç */
        }
      }, 150);
    };
    el.addEventListener("scroll", kaydet, { passive: true });
    return () => {
      clearTimeout(bekle);
      el.removeEventListener("scroll", kaydet);
    };
  }, [anahtar, hazir, sp]);

  const kabuk = (
    <div ref={kap} className="fixed inset-0 z-[150] overflow-y-auto" style={{ background: arkaPlan, color: metinRenk }}>
      {children}
    </div>
  );
  return hazir ? createPortal(kabuk, document.body) : <div className="fixed inset-0 z-[150]" style={{ background: arkaPlan }} />;
}
