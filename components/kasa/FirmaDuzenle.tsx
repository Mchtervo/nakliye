"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import { firmaBirlestir, firmaEkle, firmaGuncelle, firmaSil, type FirmaSonuc } from "@/app/firma-actions";
import { uygulamayiGuncelle } from "@/components/Guncelleme";
import AltPanel from "@/components/ana/AltPanel";
import { Uyari } from "@/components/uyelik/Alanlar";

/** telefon / vergiNo verilmezse (undefined) formda yalnız ad düzeltilir */
type Firma = {
  id: number;
  ad: string;
  telefon?: string | null;
  vergiNo?: string | null;
  yukSayisi?: number;
};

export type DigerFirma = { id: number; ad: string; yukSayisi?: number };

function seferEtiketi(n?: number): string {
  if (n === undefined) return "";
  return n === 0 ? "0 sefer" : `${n} sefer`;
}

function surumUyusmazligiMi(hata: unknown): boolean {
  const m = hata instanceof Error ? hata.message : String(hata || "");
  return /Server Action|deployment|Failed to fetch/i.test(m);
}

function Form({
  firma,
  digerFirmalar = [],
  detaySayfasi = false,
  onBirlestir,
  onSil,
  kapat,
}: {
  firma: Firma;
  digerFirmalar?: DigerFirma[];
  detaySayfasi?: boolean;
  onBirlestir?: (hedefId: number) => void;
  onSil?: () => void;
  kapat: () => void;
}) {
  const router = useRouter();
  const [durum, aksiyon, bekliyor] = useActionState<FirmaSonuc, FormData>(firmaGuncelle, { hata: null, tamam: false });
  const [islemBekliyor, islemBaslat] = useTransition();
  const [islemHata, setIslemHata] = useState<string | null>(null);
  const [hedefId, setHedefId] = useState("");

  useEffect(() => {
    if (durum.tamam) {
      kapat();
      router.refresh();
    }
  }, [durum, kapat, router]);

  const secenekler = digerFirmalar
    .filter((f) => f.id !== firma.id)
    .sort((a, b) => (b.yukSayisi ?? 0) - (a.yukSayisi ?? 0) || a.ad.localeCompare(b.ad, "tr"));
  const seciliHedef = secenekler.find((f) => String(f.id) === hedefId);
  const seferSayisi = firma.yukSayisi;

  function birlestirCalistir(hedef: DigerFirma) {
    const seferMetni =
      seferSayisi && seferSayisi > 0
        ? `${seferSayisi} sefer "${hedef.ad}" firmasına aktarılacak`
        : `"${firma.ad}" firmasının tüm seferleri "${hedef.ad}" firmasına aktarılacak`;
    if (!confirm(`${seferMetni} ve "${firma.ad}" kaydı silinecek. Devam edilsin mi?`)) return;
    setIslemHata(null);
    islemBaslat(async () => {
      try {
        const r = await firmaBirlestir(firma.id, hedef.id, detaySayfasi);
        if (r?.hata) {
          setIslemHata(r.hata);
        } else if (r?.tamam) {
          onBirlestir?.(hedef.id);
          kapat();
          if (detaySayfasi) router.replace(`/firmalar/${hedef.id}`);
          else router.refresh();
        }
      } catch (e) {
        if (surumUyusmazligiMi(e)) {
          setIslemHata("Uygulama güncellendi, sayfa yenileniyor…");
          void uygulamayiGuncelle();
          return;
        }
        setIslemHata("Birleştirme yapılamadı. Sayfayı yenileyip tekrar dene.");
      }
    });
  }

  function silCalistir() {
    if (!confirm(`"${firma.ad}" firması silinsin mi?`)) return;
    setIslemHata(null);
    islemBaslat(async () => {
      try {
        const r = await firmaSil(firma.id, detaySayfasi);
        if (r?.hata) {
          setIslemHata(r.hata);
        } else if (r?.tamam) {
          onSil?.();
          kapat();
          if (detaySayfasi) router.replace("/firmalar");
          else router.refresh();
        }
      } catch (e) {
        if (surumUyusmazligiMi(e)) {
          setIslemHata("Uygulama güncellendi, sayfa yenileniyor…");
          void uygulamayiGuncelle();
          return;
        }
        setIslemHata("Firma silinemedi. Sayfayı yenileyip tekrar dene.");
      }
    });
  }

  return (
    <div className="space-y-4 px-5 pb-6 pt-1">
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#f6f7fb] px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-extrabold text-[var(--a-murekkep)]">{firma.ad}</p>
          <p className="text-[12.5px] font-semibold text-[var(--a-ikincil)]">
            {seferSayisi === undefined
              ? "Firma kaydı"
              : seferSayisi > 0
                ? `${seferSayisi} sefer kayıtlı`
                : "Henüz sefer yok (boş kayıt)"}
          </p>
        </div>
        {!detaySayfasi && (
          <Link
            href={`/firmalar/${firma.id}`}
            onClick={kapat}
            className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[12.5px] font-bold text-[#3730a3] shadow-sm"
          >
            Seferleri gör →
          </Link>
        )}
      </div>

      <form action={aksiyon} onSubmit={(e) => e.stopPropagation()} className="space-y-2.5">
        <div>
          <h2 className="text-[14.5px] font-extrabold text-[var(--a-murekkep)]">1. İsmini değiştir</h2>
          <p className="text-[12px] text-[var(--a-ikincil)]">
            Yeni bir isim yazarsan bu firmadaki tüm seferler yeni isimle görünür.
          </p>
        </div>
        <input type="hidden" name="firmaId" value={firma.id} />
        <label className="block">
          <span className="ana-etiket">Firma adı</span>
          <input name="ad" required maxLength={120} defaultValue={firma.ad} className="ana-alan" />
        </label>
        {firma.telefon !== undefined && (
          <>
            <label className="block">
              <span className="ana-etiket">Telefon</span>
              <input name="telefon" type="tel" inputMode="tel" maxLength={30} defaultValue={firma.telefon ?? ""} className="ana-alan" placeholder="İsteğe bağlı" />
            </label>
            <label className="block">
              <span className="ana-etiket">Vergi no</span>
              <input name="vergiNo" inputMode="numeric" maxLength={20} defaultValue={firma.vergiNo ?? ""} className="ana-alan" placeholder="İsteğe bağlı" />
            </label>
          </>
        )}
        {(durum.hata || islemHata) && <Uyari>{islemHata || durum.hata}</Uyari>}
        {durum.birlestir && (
          <button
            type="button"
            disabled={islemBekliyor}
            onClick={() => birlestirCalistir(durum.birlestir!)}
            className="w-full rounded-2xl border border-[#c7cffd] bg-[#eef0ff] py-3 text-[14px] font-bold text-[#3730a3]"
          >
            {islemBekliyor ? "Aktarılıyor…" : `Seferleri "${durum.birlestir.ad}" firmasına aktar ve bunu sil`}
          </button>
        )}
        <button type="submit" disabled={bekliyor || islemBekliyor} className="ana-ana-dugme w-full">
          {bekliyor ? "Kaydediliyor…" : "İsmi kaydet"}
        </button>
      </form>

      {secenekler.length > 0 && (
        <div className="space-y-2.5 border-t border-[var(--a-cizgi)] pt-4">
          <div>
            <p className="text-[14.5px] font-extrabold text-[var(--a-murekkep)]">2. Başka kayıtlı firmaya aktar</p>
            <p className="mt-0.5 text-[12px] text-[var(--a-ikincil)]">
              {seferSayisi && seferSayisi > 0
                ? `Bu firmadaki ${seferSayisi} sefer seçtiğin firmaya taşınır, "${firma.ad}" silinir.`
                : `Yanlış yazıldıysa tüm seferleri doğru firmaya taşıyıp "${firma.ad}" kaydını silebilirsin.`}
            </p>
          </div>
          <label className="block">
            <span className="ana-etiket">Doğru firma</span>
            <select
              value={hedefId}
              onChange={(e) => setHedefId(e.target.value)}
              disabled={islemBekliyor}
              className="ana-alan"
            >
              <option value="">Doğru firmayı seç…</option>
              {secenekler.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.yukSayisi !== undefined ? `${f.ad} (${seferEtiketi(f.yukSayisi)})` : f.ad}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!seciliHedef || islemBekliyor}
            onClick={() => seciliHedef && birlestirCalistir(seciliHedef)}
            className="w-full rounded-2xl border border-[#c7cffd] bg-[#eef0ff] py-3 text-[14px] font-bold text-[#3730a3] disabled:opacity-45"
          >
            {islemBekliyor
              ? "Aktarılıyor…"
              : seciliHedef
                ? `${seferSayisi && seferSayisi > 0 ? `${seferSayisi} seferi` : "Seferleri"} "${seciliHedef.ad}" firmasına aktar ve bunu sil`
                : "Seferleri aktar ve bu firmayı sil"}
          </button>
        </div>
      )}

      <div className="border-t border-[var(--a-cizgi)] pt-3">
        {seferSayisi === undefined || seferSayisi === 0 ? (
          <button
            type="button"
            disabled={islemBekliyor}
            onClick={silCalistir}
            className="w-full rounded-2xl border border-[#fecaca] bg-[#fef2f2] py-2.5 text-[14px] font-bold text-[#dc2626] disabled:opacity-50"
          >
            {islemBekliyor ? "Siliniyor…" : "Bu boş firmayı sil"}
          </button>
        ) : (
          <p className="text-center text-[12px] text-[var(--a-ikincil)]">
            Bu firmada {seferSayisi} sefer var — kaldırmak için 2. adımdan doğru firmaya aktar.
          </p>
        )}
      </div>
    </div>
  );
}

function YeniFirmaForm({ kapat }: { kapat: () => void }) {
  const router = useRouter();
  const [durum, aksiyon, bekliyor] = useActionState<FirmaSonuc, FormData>(firmaEkle, { hata: null, tamam: false });
  useEffect(() => {
    if (durum.tamam) {
      kapat();
      router.refresh();
    }
  }, [durum, kapat, router]);

  return (
    <form action={aksiyon} onSubmit={(e) => e.stopPropagation()} className="space-y-3 px-5 pb-6 pt-1">
      <h2 className="text-[1.3rem] font-extrabold">Yeni firma ekle</h2>
      <p className="text-[13px] text-[var(--a-ikincil)]">
        Doğru firma adını ekle; istersen sonra yanlış yazılmış firmaların seferlerini buna aktarabilirsin.
      </p>
      <label className="block">
        <span className="ana-etiket">Firma adı</span>
        <input name="ad" required maxLength={120} placeholder="Örnek: Gimsa Lojistik" className="ana-alan" />
      </label>
      <label className="block">
        <span className="ana-etiket">Telefon (isteğe bağlı)</span>
        <input name="telefon" type="tel" inputMode="tel" maxLength={30} placeholder="0532 123 45 67" className="ana-alan" />
      </label>
      {durum.hata && <Uyari>{durum.hata}</Uyari>}
      <button type="submit" disabled={bekliyor} className="ana-ana-dugme w-full">
        {bekliyor ? "Ekleniyor…" : "Firmayı ekle"}
      </button>
    </form>
  );
}

/** Yeni firma ekleme düğmesi + alttan açılan form (Firmalarım sayfasında). */
export function YeniFirmaEkle({ sinif }: { sinif?: string }) {
  const [acik, setAcik] = useState(false);
  const kapat = () => setAcik(false);
  return (
    <>
      <button type="button" onClick={() => setAcik(true)} className={sinif || "ana-ana-dugme !min-h-12 gap-2 !text-[15px]"}>
        <span className="text-[1.25rem] leading-none" aria-hidden>
          +
        </span>
        Yeni firma ekle
      </button>
      <AltPanel acik={acik} etiket="Yeni firma ekle" kapat={kapat}>
        {acik && <YeniFirmaForm kapat={kapat} />}
      </AltPanel>
    </>
  );
}

/** Firma düzenleme / birleştirme / silme düğmesi + alttan açılan panel. */
export default function FirmaDuzenle({
  firma,
  digerFirmalar,
  detaySayfasi = false,
  onBirlestir,
  onSil,
  ikon = false,
  hap = false,
  acikZemin = false,
}: {
  firma: Firma;
  /** Birleştirme seçimi için diğer firmalar */
  digerFirmalar?: DigerFirma[];
  /** Firma detay sayfasındaysa birleştirme hedef firmaya, silme firmalara gider */
  detaySayfasi?: boolean;
  onBirlestir?: (hedefId: number) => void;
  onSil?: () => void;
  /** Küçük kalem düğmesi (başlıkta / formda) */
  ikon?: boolean;
  /** Okunaklı "Düzenle" hap düğmesi (firma satırında) */
  hap?: boolean;
  /** Kalem açık zeminde (beyaz kart, form) */
  acikZemin?: boolean;
}) {
  const [acik, setAcik] = useState(false);
  const kapat = () => setAcik(false);
  const panelIcerik = acik ? (
    <Form
      firma={firma}
      digerFirmalar={digerFirmalar}
      detaySayfasi={detaySayfasi}
      onBirlestir={onBirlestir}
      onSil={onSil}
      kapat={kapat}
    />
  ) : null;

  if (hap) {
    return (
      <>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setAcik(true);
          }}
          className="shrink-0 rounded-full bg-[#eef0ff] px-3.5 py-2 text-[13px] font-bold text-[#3730a3]"
        >
          Düzenle
        </button>
        <AltPanel acik={acik} etiket="Firmayı düzenle" kapat={kapat}>
          {panelIcerik}
        </AltPanel>
      </>
    );
  }

  if (ikon) {
    return (
      <>
        <button
          type="button"
          onClick={(e) => {
            // Satır bağlantısının içindeyse sayfaya gitmesin
            e.preventDefault();
            e.stopPropagation();
            setAcik(true);
          }}
          aria-label={`${firma.ad} firmasını düzenle`}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${acikZemin ? "bg-[#eef0ff] text-[#4338ca]" : "bg-white/15 text-white"}`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]" aria-hidden>
            <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />
          </svg>
        </button>
        <AltPanel acik={acik} etiket="Firmayı düzenle" kapat={kapat}>
          {panelIcerik}
        </AltPanel>
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setAcik(true)}
        className="mb-3 flex w-full items-center justify-center gap-2 rounded-[1.4rem] bg-white py-3 text-[14.5px] font-bold text-[var(--a-indigo)] shadow-[var(--a-golge)]"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden>
          <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />
        </svg>
        Firma bilgilerini düzenle / birleştir
      </button>
      <AltPanel acik={acik} etiket="Firmayı düzenle" kapat={kapat}>
        {panelIcerik}
      </AltPanel>
    </>
  );
}
