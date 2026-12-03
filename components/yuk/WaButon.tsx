"use client";

import { useState, useTransition } from "react";
import { ilanIletisimeGecildi, ilanWaSor } from "@/app/ai-actions";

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
 * Yönetici: hazır soru mesajı sunucudaki WhatsApp'tan otomatik gider; cevap gelince bildirim düşer.
 * Üye: kendi WhatsApp'ı açılır (eskisi gibi).
 */
export default function WaButon({
  ilanId,
  waUrl,
  uye,
  className,
  children,
}: {
  ilanId: number;
  waUrl: string;
  uye: boolean;
  className: string;
  children: React.ReactNode;
}) {
  const [bekliyor, baslat] = useTransition();
  const [sonuc, setSonuc] = useState<{ ok: boolean; mesaj: string } | null>(null);

  if (uye) {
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

  function sor() {
    baslat(async () => {
      try {
        const r = await ilanWaSor(ilanId);
        setSonuc(r);
      } catch {
        setSonuc({ ok: false, mesaj: "Gönderilemedi (sunucu hatası)." });
      }
      window.setTimeout(() => setSonuc((s) => (s?.ok ? null : s)), 9000);
    });
  }

  return (
    <span className="relative flex flex-1 [&>button]:w-full [&>button]:whitespace-nowrap">
      <button type="button" disabled={bekliyor} onClick={sor} className={`${className} disabled:opacity-60`} aria-label="WhatsApp'tan otomatik sor">
        {children}
        {bekliyor && <span className="sr-only">Gönderiliyor</span>}
      </button>
      {sonuc && (
        <span
          role="status"
          className={`absolute left-0 right-0 top-full z-20 mt-1 rounded-lg px-2.5 py-2 text-[12px] font-semibold leading-snug shadow-lg ${
            sonuc.ok ? "bg-[#dcfce7] text-[#15803d]" : "bg-[#fee2e2] text-[#b91c1c]"
          }`}
        >
          {sonuc.mesaj}
          {!sonuc.ok && (
            <a href={waUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => waUygulamadaAc(e, waUrl)} className="mt-1 block underline underline-offset-2">
              Kendi WhatsApp&apos;ımdan yaz →
            </a>
          )}
        </span>
      )}
    </span>
  );
}
