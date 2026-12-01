"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { yukEkle, yukGuncelle, type FormSonuc } from "@/app/actions";
import TutarKdvGirisi from "@/components/TutarKdvGirisi";
import RotaCizgi from "@/components/yuk/RotaCizgi";
import { seferKmTahmini } from "@/lib/seferYer";
import type { AracSecenek } from "@/lib/aktifArac";
import { HareketKok } from "@/components/ana/Hareket";
import FirmaDuzenle from "@/components/kasa/FirmaDuzenle";
import { sakaGoster, sakaMesaji, seferTepkisi, sesliTepkiAcikMi, sesliTepkiAyarla, tutarYazisiTL } from "@/lib/sesliTepki";

export type YukFormBaslangic = {
  id: number;
  tarih: string;
  firmaId: number;
  nereden: string;
  nereye: string;
  aciklama: string;
  tutarYazi: string;
  kdvli: boolean;
  kdvDahilMi: boolean;
  /** Elle girilmiş km (boşsa otomatik) */
  km?: string;
  /** Seferi yapan araç (boşsa ilk araç) */
  aracId?: number | null;
};

/** AI ilanından gelen ön dolgu (yeni yük eklerken). */
export type YukFormHazirlik = {
  nereden?: string;
  nereye?: string;
  firmaAdi?: string;
  tutarYazi?: string;
  aciklama?: string;
};

const IKON: Record<string, ReactNode> = {
  takvim: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  bina: <path d="M4 21V5l8-2v18M12 21h8V9l-8-2M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2" />,
  pin: (
    <>
      <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  yol: <path d="M9 3 6 21M15 3l3 18M12 5v2M12 11v2M12 17v2" />,
  telefon: <path d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" />,
  tir: (
    <>
      <path d="M2.5 6.5h11v9h-11zM13.5 9.5h4l3 3v3h-7" />
      <circle cx="6.5" cy="17" r="1.8" />
      <circle cx="17" cy="17" r="1.8" />
    </>
  ),
  not: <path d="M7 3h7l4 4v14H7zM14 3v4h4M9.5 12h5M9.5 16h5" />,
};

function Ikon({ ad }: { ad: string }) {
  return (
    <span className="sf-alan-ikon" aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {IKON[ad]}
      </svg>
    </span>
  );
}

/**
 * Sefer formu (yeni / düzenle): lacivert başlıkta canlı rota, altında
 * beyaz sayfada alanlar. Kayıt ve hesap kuralları sunucuda (yukEkle/yukGuncelle).
 */
export default function YukForm({
  firmalar,
  araclar = [],
  bugunTarih,
  baslangic,
  hazir,
  baslik,
  altBaslik,
  ust,
  saka = null,
}: {
  firmalar: { id: number; ad: string; telefon?: string | null; yukSayisi?: number }[];
  /** Birden fazla araç varsa "Hangi tır?" seçimi görünür */
  araclar?: AracSecenek[];
  bugunTarih: string;
  baslangic?: YukFormBaslangic;
  hazir?: YukFormHazirlik;
  baslik: string;
  altBaslik: string;
  /** Başlık altı bilgi (ör. "Bulunan ilandan dolduruldu") */
  ust?: ReactNode;
  /** Eğlence modu açıksa: tır başına şoför adı + unvanları (şaka mesajı / sesli tepki) */
  saka?: Record<number, { ad: string; unvanlar: string[] }> | null;
}) {
  const duzenle = Boolean(baslangic);
  const [durum, aksiyon, bekliyor] = useActionState<FormSonuc, FormData>(duzenle ? yukGuncelle : yukEkle, null);

  const eslesenFirma = hazir?.firmaAdi
    ? firmalar.find((f) => f.ad.toLocaleLowerCase("tr") === hazir.firmaAdi?.toLocaleLowerCase("tr"))
    : undefined;

  const [firmaSecim, setFirmaSecim] = useState(() => {
    if (baslangic) return String(baslangic.firmaId);
    if (eslesenFirma) return String(eslesenFirma.id);
    if (hazir?.firmaAdi || firmalar.length === 0) return "yeni";
    return "";
  });

  const seciliFirma = firmalar.find((f) => String(f.id) === firmaSecim);

  // Bu telefonun bildirim adresi: "Yeni sefer" bildirimi kaydı girene gitmesin
  const [cihaz, setCihaz] = useState("");
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .getRegistration()
      .then((k) => k?.pushManager.getSubscription())
      .then((a) => a?.endpoint && setCihaz(a.endpoint))
      .catch(() => {});
  }, []);

  const [seciliAraclar, setSeciliAraclar] = useState<number[]>(() => {
    const ilk = araclar.find((a) => a.aktif)?.id ?? araclar[0]?.id;
    return ilk != null ? [ilk] : [];
  });

  const [sesAcik, setSesAcik] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setSesAcik(sesliTepkiAcikMi()), 0);
    return () => clearTimeout(t);
  }, []);

  const [nereden, setNereden] = useState(baslangic?.nereden || hazir?.nereden || "");
  const [nereye, setNereye] = useState(baslangic?.nereye || hazir?.nereye || "");
  const tahminiKm = nereden.trim() && nereye.trim() ? seferKmTahmini(nereden, nereye) : null;

  return (
    <HareketKok>
    <div className="sf-sayfa">
      <header className="ana-ust sf-ust">
        <div className="ana-ust-zemin" aria-hidden />
        <div className="ana-ic relative">
          <div className="ana-gir flex items-center gap-3 pt-3">
            <Link href="/yukler" aria-label="Seferlere dön" className="ana-zil flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                <path d="M19 12H5M11 6l-6 6 6 6" />
              </svg>
            </Link>
            <div className="min-w-0 leading-tight">
              <p className="text-[12.5px] font-semibold text-[#9fb0ff]">Nakliye Defteri</p>
              <h1 className="text-[1.6rem] font-extrabold tracking-[-0.03em] text-white">{baslik}</h1>
            </div>
          </div>
          <p className="ana-gir mt-0.5 text-[14px] text-[#b8c1f5]" style={{ animationDelay: "40ms" }}>
            {altBaslik}
          </p>
          <div className="ana-gir" style={{ animationDelay: "60ms" }}>
            <RotaCizgi sol={nereden.trim() || null} sag={nereye.trim() || null} />
          </div>
        </div>
      </header>

      <div className="ana-ic relative z-10">
        <form
          action={aksiyon}
          onSubmit={(e) => {
            if (duzenle || !saka) return;
            // Dokunuşun içinde: telefon sesi ancak böyle çalar
            const t = (e.currentTarget.elements.namedItem("tutar") as HTMLInputElement | null)?.value ?? "";
            seferTepkisi(tutarYazisiTL(t));
            const idler = araclar.length > 1 ? seciliAraclar : araclar.map((a) => a.id);
            sakaGoster(idler.map((id) => saka[id]).filter(Boolean).map((b) => sakaMesaji(b.ad, b.unvanlar)));
          }}
          className="sf-kagit ana-gir" style={{ animationDelay: "100ms" }}>
          <span className="sf-tutamac" aria-hidden />
          {baslangic && <input type="hidden" name="yukId" value={baslangic.id} />}
          {cihaz && <input type="hidden" name="cihaz" value={cihaz} />}
          {ust}

          <div>
            <label htmlFor="tarih" className="sf-etiket">
              Tarih
            </label>
            <div className="sf-alan">
              <Ikon ad="takvim" />
              <input id="tarih" name="tarih" type="date" required defaultValue={baslangic?.tarih || bugunTarih} className="sf-girdi" />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="firmaId" className="sf-etiket">
                Firma
              </label>
              <div className="flex items-center gap-3">
                <Link href="/firmalar" className="ana-link !text-[12.5px]">
                  Firmalarım
                </Link>
                {firmaSecim !== "yeni" && (
                  <button type="button" onClick={() => setFirmaSecim("yeni")} className="ana-link !text-[12.5px]">
                    + Yeni firma
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="sf-alan min-w-0 flex-1">
                <Ikon ad="bina" />
                <select id="firmaId" name="firmaId" required value={firmaSecim} onChange={(e) => setFirmaSecim(e.target.value)} className="sf-girdi sf-secim">
                  <option value="" disabled>
                    Firma seç…
                  </option>
                  {firmalar.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.yukSayisi !== undefined ? `${f.ad} (${f.yukSayisi} sefer)` : f.ad}
                    </option>
                  ))}
                  <option value="yeni">+ Yeni firma ekle</option>
                </select>
              </div>
              {/* Seçili firmanın adı yanlış girildiyse buradan düzeltilir, birleştirilir veya silinir */}
              {seciliFirma && (
                <FirmaDuzenle
                  ikon
                  acikZemin
                  firma={{ id: seciliFirma.id, ad: seciliFirma.ad, yukSayisi: seciliFirma.yukSayisi }}
                  digerFirmalar={firmalar.map((f) => ({ id: f.id, ad: f.ad, yukSayisi: f.yukSayisi }))}
                  onBirlestir={(hedefId) => setFirmaSecim(String(hedefId))}
                  onSil={() => setFirmaSecim("")}
                />
              )}
            </div>
            {seciliFirma && (
              <div className="mt-1.5 flex items-center justify-between px-1 text-[12px] text-[var(--a-ikincil)]">
                <span>
                  {seciliFirma.yukSayisi && seciliFirma.yukSayisi > 0
                    ? `Bu firmada ${seciliFirma.yukSayisi} sefer kayıtlı`
                    : "Bu firmada henüz sefer yok"}
                </span>
                <Link href={`/firmalar/${seciliFirma.id}`} className="font-bold text-[#3730a3]">
                  Seferleri gör →
                </Link>
              </div>
            )}
          </div>

          {firmaSecim === "yeni" && (
            <div className="reveal">
              <label htmlFor="yeniFirmaAdi" className="sf-etiket">
                Yeni firma adı
              </label>
              <div className="sf-alan">
                <Ikon ad="bina" />
                <input
                  id="yeniFirmaAdi"
                  name="yeniFirmaAdi"
                  type="text"
                  required
                  placeholder="Örnek: ABC Lojistik"
                  defaultValue={eslesenFirma ? "" : hazir?.firmaAdi || ""}
                  className="sf-girdi"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="firmaTelefon" className="sf-etiket">
              Müşteri telefonu <span className="font-medium text-[var(--a-ikincil)]">(ödeme için aranacak kişi)</span>
            </label>
            <div className="sf-alan">
              <Ikon ad="telefon" />
              {/* key: firma veya kayıtlı numara değişince o firmanın güncel numarası gelir */}
              <input
                key={`${firmaSecim}:${seciliFirma?.telefon ?? ""}`}
                id="firmaTelefon"
                name="firmaTelefon"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                maxLength={20}
                placeholder="Örnek: 0532 123 45 67"
                defaultValue={seciliFirma?.telefon ?? ""}
                className="sf-girdi"
              />
            </div>
          </div>

          {araclar.length > 1 && !duzenle && (
            <div>
              <p className="sf-etiket">
                Tır / şoför <span className="font-medium text-[var(--a-ikincil)]">(birden fazla seçebilirsin)</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {araclar.map((a) => {
                  const secili = seciliAraclar.includes(a.id);
                  return (
                    <label
                      key={a.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-2xl border px-3 py-2.5 text-[13.5px] font-semibold ${
                        secili ? "border-[#4f46e5] bg-[#eef1fd] text-[#312e81]" : "border-[#dfe3f0] bg-white text-[#3b4262]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        name="aracId"
                        value={a.id}
                        checked={secili}
                        onChange={() =>
                          setSeciliAraclar((o) => (o.includes(a.id) ? (o.length > 1 ? o.filter((x) => x !== a.id) : o) : [...o, a.id]))
                        }
                        className="h-5 w-5 rounded accent-[#4f46e5]"
                      />
                      {a.etiket}
                    </label>
                  );
                })}
              </div>
              {seciliAraclar.length > 1 && (
                <p className="mt-1.5 rounded-xl bg-[#fff7e6] px-3 py-2 text-[12.5px] font-semibold text-[#92400e]">
                  {seciliAraclar.length} tır seçili: aşağıya <b>toplam</b> navlunu yaz, tırlara eşit bölünür ve her tıra ayrı sefer kaydedilir.
                </p>
              )}
            </div>
          )}

          {araclar.length > 1 && duzenle && (
            <div>
              <label htmlFor="aracId" className="sf-etiket">
                Tır / şoför
              </label>
              <div className="sf-alan">
                <Ikon ad="tir" />
                <select
                  id="aracId"
                  name="aracId"
                  defaultValue={String(
                    (baslangic ? (baslangic.aracId ?? araclar[0]?.id) : araclar.find((a) => a.aktif)?.id) ?? ""
                  )}
                  className="sf-girdi sf-secim"
                >
                  {araclar.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.etiket}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="nereden" className="sf-etiket">
              Nereden
            </label>
            <div className="sf-alan">
              <Ikon ad="pin" />
              <input id="nereden" name="nereden" type="text" required placeholder="Örnek: Mersin" value={nereden} onChange={(e) => setNereden(e.target.value)} className="sf-girdi" autoComplete="off" />
            </div>
          </div>

          <div>
            <label htmlFor="nereye" className="sf-etiket">
              Nereye
            </label>
            <div className="sf-alan">
              <Ikon ad="pin" />
              <input id="nereye" name="nereye" type="text" required placeholder="Örnek: İstanbul" value={nereye} onChange={(e) => setNereye(e.target.value)} className="sf-girdi" autoComplete="off" />
            </div>
          </div>

          <div>
            <label htmlFor="km" className="sf-etiket">
              Kilometre <span className="font-medium text-[var(--a-ikincil)]">(boş bırakırsan otomatik)</span>
            </label>
            <div className="sf-alan">
              <Ikon ad="yol" />
              <input
                id="km"
                name="km"
                type="text"
                inputMode="numeric"
                placeholder={tahminiKm !== null ? `≈ ${tahminiKm.toLocaleString("tr-TR")} km` : "Örnek: 450"}
                defaultValue={baslangic?.km || ""}
                className="sf-girdi"
              />
              {tahminiKm !== null && tahminiKm > 0 && <span className="shrink-0 text-[11.5px] text-[var(--a-ikincil)]">tahmini</span>}
            </div>
            <p className="mt-1 text-[11.5px] text-[var(--a-ikincil)]">
              {tahminiKm === null
                ? nereden.trim() && nereye.trim()
                  ? "Yer tanınmadı — km'yi elle yaz."
                  : "Nereden ve nereye yazınca tahmini km çıkar."
                : tahminiKm === 0
                  ? "Aynı il içi — gerçek km'yi elle yazabilirsin."
                  : `Tahmin: ${tahminiKm.toLocaleString("tr-TR")} km (il merkezleri arası). Farklıysa yaz.`}
            </p>
          </div>

          <TutarKdvGirisi
            tema="acik"
            etiket={seciliAraclar.length > 1 && !duzenle ? `Toplam navlun (${seciliAraclar.length} tıra bölünür)` : "Navlun"}
            seferKurali
            baslangicTutar={baslangic?.tutarYazi || hazir?.tutarYazi || ""}
            baslangicKdvli={baslangic?.kdvli}
            baslangicKdvDahilMi={baslangic?.kdvDahilMi ?? true}
            kdvEtiketi="KDV"
            kdvNotu="Müşteri faturasındaki KDV — devlet borcu sayılır."
          />

          <div>
            <label htmlFor="aciklama" className="sf-etiket">
              Açıklama <span className="font-medium text-[var(--a-ikincil)]">(isteğe bağlı)</span>
            </label>
            <div className="sf-alan">
              <Ikon ad="not" />
              <input id="aciklama" name="aciklama" type="text" placeholder="Örnek: 24 ton demir" defaultValue={baslangic?.aciklama || hazir?.aciklama || ""} className="sf-girdi" />
            </div>
          </div>

          {!duzenle && (
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-[#f3f5fb] p-3">
              <input type="checkbox" name="odendiMi" value="1" className="h-5 w-5 rounded accent-[#4f46e5]" />
              <span className="text-[13.5px] font-semibold">Ödemesi peşin alındı (ödendi olarak kaydet)</span>
            </label>
          )}

          {duzenle && (
            <p className="rounded-2xl bg-[#eef1fd] px-3 py-2.5 text-[12.5px] text-[#3b4262]">
              Ödeme durumu tahsilatlara göre kendiliğinden güncellenir. Eksik ödemeyi Seferler&apos;de &quot;Ödeme gir&quot; ile ekle.
            </p>
          )}

          {durum?.hata && (
            <p role="alert" className="rounded-2xl bg-[#fee2e2] px-3 py-2.5 text-[13.5px] font-semibold text-[#b91c1c]">
              {durum.hata}
            </p>
          )}

          {!duzenle && saka && (
            <button
              type="button"
              onClick={() => {
                sesliTepkiAyarla(!sesAcik);
                setSesAcik(!sesAcik);
              }}
              className="self-start rounded-full bg-[#f3f5fb] px-3 py-1.5 text-[12.5px] font-bold text-[#3b4262]"
            >
              {sesAcik ? "🔊 Sesli tepki açık" : "🔇 Sesli tepki kapalı"}
            </button>
          )}

          <button type="submit" disabled={bekliyor} className="ana-ana-dugme w-full !min-h-12 !text-[15px] disabled:opacity-60">
            {bekliyor ? "Kaydediliyor…" : duzenle ? "Değişiklikleri kaydet" : "Seferi kaydet"}
          </button>
        </form>
      </div>
    </div>
    </HareketKok>
  );
}
