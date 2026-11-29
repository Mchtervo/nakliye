"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { fbCerezKaydet, fbOturumKaldir, type AiSonuc } from "@/app/ai-actions";

/** Bağımsız yedek Facebook hesabının Cookie-Editor JSON çıktısını kaydeder, siler ve canlı grup/yük taraması yapar. */
export default function FacebookCerezForm({ oturumVar }: { oturumVar: boolean }) {
  const [durum, aksiyon, bekliyor] = useActionState<AiSonuc, FormData>(
    fbCerezKaydet,
    null
  );
  const [ekDurum, setEkDurum] = useState<AiSonuc>(null);
  const [siliniyor, silBaslat] = useTransition();
  const [testEdiliyor, setTestEdiliyor] = useState(false);
  const [tamTaraniyor, setTamTaraniyor] = useState(false);
  const [tamIlerleme, setTamIlerleme] = useState<string | null>(null);
  const [bulunanIlanSayisi, setBulunanIlanSayisi] = useState<number | null>(null);

  useEffect(() => {
    if (!oturumVar) return;
    let iptal = false;
    fetch("/api/ai/fb-test", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { durum?: string; mesaj?: string } | null) => {
        if (iptal || !j) return;
        if (j.durum === "calisiyor") {
          setTamIlerleme(j.mesaj || "Arka plan taraması devam ediyor...");
          setTamTaraniyor(true);
        }
      })
      .catch(() => null);
    return () => {
      iptal = true;
    };
  }, [oturumVar]);

  useEffect(() => {
    if (!tamTaraniyor) return;
    const aralik = setInterval(async () => {
      try {
        const r = await fetch("/api/ai/fb-test", { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as {
          durum?: string;
          mesaj?: string;
          yeniIlan?: number;
        };
        if (j.mesaj) setTamIlerleme(j.mesaj);
        if (j.durum === "bitti") {
          setTamTaraniyor(false);
          setBulunanIlanSayisi(j.yeniIlan ?? 0);
          setEkDurum({ bilgi: j.mesaj || "Tarama tamamlandı." });
          setTamIlerleme(null);
        } else if (j.durum === "hata") {
          setTamTaraniyor(false);
          setEkDurum({ hata: j.mesaj || "Tarama sırasında hata oluştu." });
          setTamIlerleme(null);
        }
      } catch {
        /* geçici ağ hatası — sonraki yoklamada devam */
      }
    }, 3000);
    return () => clearInterval(aralik);
  }, [tamTaraniyor]);

  async function canliTestYap() {
    setTestEdiliyor(true);
    setEkDurum(null);
    setBulunanIlanSayisi(null);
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

  async function tamKoridorTara() {
    setEkDurum(null);
    setBulunanIlanSayisi(null);
    setTamIlerleme("10 Facebook yük grubu için tarama başlatılıyor...");
    setTamTaraniyor(true);
    try {
      const yanit = await fetch("/api/ai/fb-test?tam=1", { method: "POST" });
      const veri = (await yanit.json()) as { basladi?: boolean; hata?: string };
      if (!yanit.ok || veri.hata) {
        setTamTaraniyor(false);
        setTamIlerleme(null);
        setEkDurum({ hata: veri.hata || "Tarama başlatılamadı." });
      }
    } catch {
      setTamTaraniyor(false);
      setTamIlerleme(null);
      setEkDurum({ hata: "Tarama başlatılırken bağlantı koptu." });
    }
  }

  const mesgul = bekliyor || siliniyor || testEdiliyor || tamTaraniyor;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-amber/30 bg-amber/10 px-3 py-2.5 text-xs text-paper space-y-1">
        <p className="font-bold text-amber">Önemli Güvenlik Kuralı (Şahsi Hesabın Ban Yemesin!):</p>
        <p>
          Kendi hakiki Facebook hesabının içinden <em>&quot;Ek Profil&quot;</em> açma — ikisi aynı hesaba bağlıdır!
          Bilgisayarda ayrı tarayıcı aç, tamamen ayrı/boş bir e-posta adresiyle{" "}
          <strong>sıfırdan bağımsız yeni bir Facebook hesabı</strong> kur ve onun çerezini yapıştır.
        </p>
      </div>

      <form action={aksiyon} className="space-y-2.5">
        <div className="rounded-xl border border-white/10 bg-white/4 px-3 py-2.5 text-xs text-fog space-y-1">
          <p className="font-semibold text-paper">Ücretsiz &amp; Spamsız Kurulum (0 TL):</p>
          <p>1. Ayrı tarayıcıda açtığın <strong>bağımsız yedek Facebook hesabına</strong> giriş yap.</p>
          <p>2. <strong>Cookie-Editor</strong> eklentisinden <strong>Export → JSON</strong> ile çerezi kopyala.</p>
          <p>3. Aşağıya yapıştırıp <strong>Kaydet</strong>&apos;e bas; aşağıdaki tuşlarla hem bağlantıyı hem 10 grupluk koridor taramasını anında başlatabilirsin.</p>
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
          disabled={mesgul}
          className="btn btn-amber w-full !py-2.5 text-sm disabled:opacity-50"
        >
          {bekliyor ? "Kaydediliyor..." : oturumVar ? "Oturumu Güncelle" : "Facebook Oturumunu Bağla"}
        </button>
      </form>

      {oturumVar && (
        <div className="space-y-2">
          <button
            type="button"
            disabled={mesgul}
            onClick={tamKoridorTara}
            className="btn btn-amber w-full !py-2.5 text-xs sm:text-sm font-bold disabled:opacity-50"
          >
            {tamTaraniyor
              ? "10 Grup Taranıyor (Canlı İlerleme Aşağıda)..."
              : "Şimdi 10 Grubu Tara & Güzergâhımda Yük Bul (~2 dk)"}
          </button>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={mesgul}
              onClick={canliTestYap}
              className="btn btn-teal flex-1 !py-2 text-xs sm:text-sm disabled:opacity-50"
            >
              {testEdiliyor ? "1 Grup Okunuyor (~20 sn)..." : "Hızlı Bağlantı Testi (1 Grup)"}
            </button>
            <button
              type="button"
              disabled={mesgul}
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
        </div>
      )}

      {tamTaraniyor && tamIlerleme && (
        <div className="rounded-xl border border-amber/35 bg-amber/10 px-3 py-2.5 text-xs font-semibold text-paper">
          ⏳ {tamIlerleme}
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
        <div className="space-y-2">
          <p className="text-sm font-semibold text-teal">{ekDurum.bilgi}</p>
          {bulunanIlanSayisi !== null && bulunanIlanSayisi > 0 && (
            <Link
              href="/ai/yukler"
              className="btn btn-teal inline-flex w-full justify-center !py-2.5 text-sm font-bold"
            >
              Yük Bul Ekranını Aç ({bulunanIlanSayisi} Yeni İlan) →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
