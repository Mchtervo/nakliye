"use client";

import { useEffect } from "react";
import { vapidAnahtar } from "@/components/PushIzinButonu";

/**
 * Giriş yapmış her cihazda bildirimi kendiliğinden açar:
 * - İzin zaten verilmişse aboneliği sessizce kurar / sunucuya yeniden kaydeder.
 * - İzin hiç sorulmamışsa ekrana ilk dokunuşta sorar (tarayıcı dokunuşsuz sormaya izin vermez).
 * iPhone/iPad'de yalnız Ana Ekrana eklenmiş uygulamada çalışır (Apple kuralı).
 */
export default function OtoBildirim({ acikAnahtar }: { acikAnahtar: string | null }) {
  useEffect(() => {
    if (!acikAnahtar) return;
    // İlham Perisi kendi adresinde ayrı uygulama: Nakliye bildirimine ASLA abone olmasın
    if (window.location.hostname.startsWith("peri.")) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (ios && !standalone) return;

    let bitti = false;

    async function kaydet() {
      if (bitti) return;
      bitti = true;
      try {
        const kayit =
          (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js"));
        await navigator.serviceWorker.ready;
        let abone = await kayit.pushManager.getSubscription();
        if (!abone) {
          abone = await kayit.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: vapidAnahtar(acikAnahtar as string) as BufferSource,
          });
        }
        await fetch("/api/push/abone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...abone.toJSON(), cihaz: navigator.userAgent }),
        });
      } catch {
        /* sessiz: Ayarlar'daki düğme yine elle açmayı sağlar */
      }
    }

    if (Notification.permission === "granted") {
      void kaydet();
      return;
    }
    if (Notification.permission !== "default") return; // engellenmiş: zorlanamaz

    const dokunus = () => {
      document.removeEventListener("click", dokunus, true);
      // İzin isteği dokunuşun içinde, beklemeden çağrılmalı
      void Notification.requestPermission().then((izin) => {
        if (izin === "granted") void kaydet();
      });
    };
    document.addEventListener("click", dokunus, true);
    return () => document.removeEventListener("click", dokunus, true);
  }, [acikAnahtar]);

  return null;
}
