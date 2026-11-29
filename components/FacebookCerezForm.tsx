"use client";

import { useActionState } from "react";
import { fbCerezKaydet, type AiSonuc } from "@/app/ai-actions";

/** Yedek Facebook hesabının Cookie-Editor JSON çıktısını sunucudaki ücretsiz okuyucuya kaydeder. */
export default function FacebookCerezForm({ oturumVar }: { oturumVar: boolean }) {
  const [durum, aksiyon, bekliyor] = useActionState<AiSonuc, FormData>(
    fbCerezKaydet,
    null
  );

  return (
    <form action={aksiyon} className="space-y-2.5">
      <div className="rounded-xl border border-white/10 bg-white/4 px-3 py-2.5 text-xs text-fog space-y-1">
        <p className="font-semibold text-paper">Ücretsiz &amp; Spamsız Otomatik Kurulum (0 TL):</p>
        <p>1. Bilgisayarda <strong>yedek/ek Facebook profiline</strong> giriş yap (hiç gruba girmemiş olsan da olur; sistem kendisi bulur).</p>
        <p>2. <strong>Cookie-Editor</strong> eklentisinden <strong>Export → JSON</strong> ile çerezi kopyala.</p>
        <p>3. Aşağıya yapıştırıp <strong>Kaydet</strong>&apos;e bas. Herkese açık grupları katılmadan anında okur; özel gruplara günde en fazla 5 adet (1+ saat arayla, spamsız) katılır.</p>
      </div>
      <label htmlFor="fb-cerez" className="etiket">
        {oturumVar ? "Facebook çerezini yenile (JSON)" : "Facebook çerezini yapıştır (JSON)"}
      </label>
      <textarea
        id="fb-cerez"
        name="cerezJson"
        rows={3}
        placeholder={'[{"name":"c_user","value":"..."}, ...]\nCookie-Editor → Export → JSON çıktısını buraya yapıştır'}
        className="alan min-h-[5.5rem] font-mono text-xs"
      />
      <button
        type="submit"
        disabled={bekliyor}
        className="btn btn-amber w-full !py-2.5 text-sm disabled:opacity-50"
      >
        {bekliyor ? "Kaydediliyor..." : oturumVar ? "Oturumu Güncelle" : "Facebook Oturumunu Bağla"}
      </button>
      {durum && "hata" in durum && (
        <p className="text-sm text-ember">{durum.hata}</p>
      )}
      {durum && "bilgi" in durum && (
        <p className="text-sm text-teal">{durum.bilgi}</p>
      )}
    </form>
  );
}
