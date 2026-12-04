"use client";

import { ilanIletisimeGecildi } from "@/app/ai-actions";

/** Telefonda wa.me yerine doğrudan WhatsApp uygulaması (araya tarayıcı girmez). */
function waUygulamadaAc(e: { preventDefault: () => void }, url: string) {
  const mobil = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const m = /^https:\/\/wa\.me\/(\d+)(?:\?text=(.*))?$/.exec(url);
  if (!mobil || !m) return;
  e.preventDefault();
  window.location.href = `whatsapp://send?phone=${m[1]}${m[2] ? `&text=${m[2]}` : ""}`;
}

/**
 * İlan kartındaki WhatsApp düğmesi.
 * Herkes için kendi WhatsApp'ı açılır. Sunucudaki (okuyan) numara ASLA yazmaz:
 * 03.12.2026'da otomatik yazınca numara kısıtlandı.
 */
export default function WaButon({
  ilanId,
  waUrl,
  className,
  children,
}: {
  ilanId: number;
  waUrl: string;
  uye?: boolean;
  className: string;
  children: React.ReactNode;
}) {

  return (
    <a
      href={waUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        waUygulamadaAc(e, waUrl);
        void ilanIletisimeGecildi(ilanId);
      }}
      className={className}
    >
      {children}
    </a>
  );
}
