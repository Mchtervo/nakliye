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
        <p className="font-semibold text-paper">Ücretsiz kurulum (3 adım — 0 TL):</p>
        <p>1. Bilgisayarda <strong>yedek bir Facebook hesabıyla</strong> giriş yap ve nakliye/tır/yük gruplarına katıl.</p>
        <p>2. Tarayıcıya ücretsiz <strong>Cookie-Editor</strong> eklentisini kur; Facebook açıkken eklentiye tıkla → <strong>Export</strong> → <strong>JSON</strong> de (otomatik kopyalar).</p>
        <p>3. Aşağıdaki kutuya yapıştırıp <strong>Kaydet</strong>&apos;e bas. Sunucu 20 dk&apos;da bir grupları okuyup ilanları ve içlerindeki WhatsApp linklerini toplar.</p>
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
