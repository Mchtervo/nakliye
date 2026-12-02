"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * İlham Perisi ayrı uygulama gibi görünsün: içerik ana menünün (dönüşümlü kapların) dışına,
 * doğrudan <body>'ye taşınır; yoksa `fixed` kap içinde kalıp görünmüyordu.
 */
export default function TamEkran({ children, arkaPlan, metinRenk = "#ffffff" }: { children: ReactNode; arkaPlan: string; metinRenk?: string }) {
  const [hazir, setHazir] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setHazir(true), 0);
    const onceki = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.body.style.overflow = onceki;
    };
  }, []);
  const kabuk = (
    <div className="fixed inset-0 z-[150] overflow-y-auto" style={{ background: arkaPlan, color: metinRenk }}>
      {children}
    </div>
  );
  return hazir ? createPortal(kabuk, document.body) : <div className="fixed inset-0 z-[150]" style={{ background: arkaPlan }} />;
}
