"use client";

import { useActionState, useState, useTransition } from "react";
import { fbCerezKaydet, fbOturumKaldir, type AiSonuc } from "@/app/ai-actions";

/** Bağımsız yedek Facebook hesabının Cookie-Editor JSON çıktısını kaydeder, siler ve canlı test eder. */
export default function FacebookCerezForm({ oturumVar }: { oturumVar: boolean }) {
  const [durum, aksiyon, bekliyor] = useActionState<AiSonuc, FormData>(
    fbCerezKaydet,
    null
  );
  const [ekDurum, setEkDurum] = useState<AiSonuc>(null);
  const [siliniyor, silBaslat] = useTransition();
  const [testEdiliyor, setTestEdiliyor] = useState(false);

  async function canliTestYap() {
    setTestEdiliyor(true);
    setEkDurum(null);
    try {
      const yanit = await fetch("/api/ai/fb-test", { method: "POST" });
      const veri = (await yanit.json()) as { ok?: boolean; mesaj?: string; hata?: string };
      if (!yanit.ok || veri.hata) {
        setEkDurum({ hata: veri.hata || "Test başarısız oldu." });
      } else {
        setEkDurum({ bilgi: veri.mesaj || "Test tamamlandı." });
      }
    } catch {
      setEkDurum({ hata: "Test sırasında bağlantı koptu, tekrar dene." });
    } finally {
      setTestEdiliyor(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-amber/30 bg-amber/10 px-3 py-2.5 text-xs text-paper space-y-1">
        <p className="font-bold text-amber">Önemli Güvenlik Kuralı (Şahsi Hesabın Ban Yemesin!):</p>
        <p>
          Kendi hakiki Facebook hesabının içinden <em>&quot;Ek Profil&quot;</em> açma — ikisi aynı hesaba bağlıdır!
          Bilgisayarda <strong>Gizli Sekme (Ctrl+Shift+N)</strong> aç, tamamen ayrı/boş bir e-posta adresiyle{" "}
          <strong>sıfırdan bağımsız yeni bir Facebook hesabı</strong> kur ve onun çerezini yapıştır.
        </p>
      </div>

      <form action={aksiyon} className="space-y-2.5">
        <div className="rounded-xl border border-white/10 bg-white/4 px-3 py-2.5 text-xs text-fog space-y-1">
          <p className="font-semibold text-paper">Ücretsiz &amp; Spamsız Kurulum (0 TL):</p>
          <p>1. Gizli sekmede açtığın <strong>bağımsız yedek Facebook hesabına</strong> giriş yap (gruba girmemiş olsan da olur).</p>
          <p>2. <strong>Cookie-Editor</strong> eklentisinden <strong>Export → JSON</strong> ile çerezi kopyala.</p>
          <p>3. Aşağıya yapıştırıp <strong>Kaydet</strong>&apos;e bas; ardından <strong>Şimdi Canlı Test Et</strong> ile grup okumasını anında gör.</p>
        </div>
        <label htmlFor="fb-cerez" className="etiket">
          {oturumVar ? "Bağımsız yedek Facebook çerezini yenile (JSON)" : "Bağımsız yedek Facebook çerezini yapıştır (JSON)"}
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
          disabled={bekliyor || siliniyor || testEdiliyor}
          className="btn btn-amber w-full !py-2.5 text-sm disabled:opacity-50"
        >
          {bekliyor ? "Kaydediliyor..." : oturumVar ? "Oturumu Güncelle" : "Facebook Oturumunu Bağla"}
        </button>
      </form>

      {oturumVar && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={testEdiliyor || siliniyor || bekliyor}
            onClick={canliTestYap}
            className="btn btn-teal flex-1 !py-2 text-xs sm:text-sm disabled:opacity-50"
          >
            {testEdiliyor ? "Facebook açılıp grup okunuyor (~20 sn)..." : "Şimdi Canlı Test Et (Grup Oku)"}
          </button>
          <button
            type="button"
            disabled={siliniyor || testEdiliyor || bekliyor}
            onClick={() => {
              silBaslat(async () => {
                setEkDurum(await fbOturumKaldir());
              });
            }}
            className="rounded-xl border border-ember/40 bg-ember/10 px-3 py-2 text-xs font-semibold text-ember hover:bg-ember/20 disabled:opacity-50"
          >
            {siliniyor ? "Siliniyor..." : "Oturumu Kaldır / Durdur"}
          </button>
        </div>
      )}

      {durum && "hata" in durum && (
        <p className="text-sm text-ember">{durum.hata}</p>
      )}
      {durum && "bilgi" in durum && (
        <p className="text-sm text-teal">{durum.bilgi}</p>
      )}
      {ekDurum && "hata" in ekDurum && (
        <p className="text-sm text-ember">{ekDurum.hata}</p>
      )}
      {ekDurum && "bilgi" in ekDurum && (
        <p className="text-sm text-teal">{ekDurum.bilgi}</p>
      )}
    </div>
  );
}
