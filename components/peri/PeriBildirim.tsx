"use client";

import { useEffect, useState } from "react";
import { vapidAnahtar } from "@/components/PushIzinButonu";

type Hal = "yok" | "kapali" | "acik" | "engelli" | "bekle" | "hata";

/**
 * İlham Perisi'nin KENDİ bildirimi: yalnız peri.<alan> adresinde, /peri-sw.js ile abone olur.
 * Bildirimler Nakliye Defteri'nden değil, İlham Perisi uygulamasından gelir.
 */
export default function PeriBildirim({ acikAnahtar }: { acikAnahtar: string | null }) {
  const [hal, setHal] = useState<Hal>("bekle");
  const [mesaj, setMesaj] = useState("");

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!window.location.hostname.startsWith("peri.") || !acikAnahtar || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        setHal("yok");
        return;
      }
      if (Notification.permission === "denied") return setHal("engelli");
      try {
        const k = await navigator.serviceWorker.register("/peri-sw.js");
        await navigator.serviceWorker.ready;
        const a = await k.pushManager.getSubscription();
        if (a && Notification.permission === "granted") {
          // Sunucudaki kaydı tazele (dosya silinmiş olabilir)
          await fetch("/api/peri/abone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...a.toJSON(), cihaz: navigator.userAgent }) });
          setHal("acik");
        } else setHal("kapali");
      } catch {
        setHal("kapali");
      }
    }, 0);
    return () => clearTimeout(t);
  }, [acikAnahtar]);

  async function ac() {
    if (!acikAnahtar) return;
    setHal("bekle");
    try {
      const izin = await Notification.requestPermission();
      if (izin !== "granted") return setHal(izin === "denied" ? "engelli" : "kapali");
      const k = await navigator.serviceWorker.register("/peri-sw.js");
      await navigator.serviceWorker.ready;
      const a = (await k.pushManager.getSubscription()) ?? (await k.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidAnahtar(acikAnahtar) as BufferSource }));
      const r = await fetch("/api/peri/abone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...a.toJSON(), cihaz: navigator.userAgent }) });
      if (!r.ok) throw new Error("Sunucu kaydı olmadı");
      setHal("acik");
    } catch (e) {
      setHal("hata");
      setMesaj(e instanceof Error ? e.message : "Açılamadı");
    }
  }

  if (hal === "yok") return null;
  if (hal === "acik") return <span className="rounded-full bg-[#16a34a] px-3 py-1.5 text-[12.5px] font-extrabold">🔔 Bildirimler açık</span>;
  if (hal === "engelli") return <span className="text-[12px] text-[#fecaca]">🔕 Bildirim izni engelli — tarayıcı / site ayarından aç.</span>;
  return (
    <span>
      <button type="button" onClick={ac} disabled={hal === "bekle"} className="rounded-full bg-white px-4 py-2 text-[13.5px] font-extrabold text-[#1e1b4b] shadow disabled:opacity-60">
        🔔 Bildirimleri aç
      </button>
      {hal === "hata" && <span className="ml-2 text-[12px] text-[#fecaca]">{mesaj}</span>}
    </span>
  );
}
