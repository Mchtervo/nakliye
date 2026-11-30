import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { HareketKok } from "@/components/ana/Hareket";
import { anaYazi } from "@/components/ana/yazi";
import RotaCizgi from "@/components/yuk/RotaCizgi";
import { aracTipiAdi } from "@/lib/arac";
import { fiyatGorunumu, gecenSure, ilanMetniTemizle } from "@/lib/ilanGorunum";
import { ilanPaylasCoz } from "@/lib/ilanPaylas";
import { anaPrisma } from "@/lib/prismaAna";
import { whatsappMesajUrl } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

async function ilaniGetir(kod: string) {
  const id = ilanPaylasCoz(kod);
  if (!id) return null;
  return anaPrisma.yukIlani.findUnique({
    where: { id },
    include: { kaynak: { select: { ad: true } } },
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ kod: string }>;
}): Promise<Metadata> {
  const { kod } = await params;
  const ilan = await ilaniGetir(kod).catch(() => null);
  if (!ilan) {
    return {
      title: "Yük İlanı | Yük Avcısı",
      description: "Paylaşılan yük ilanı görüntüleme sayfası.",
    };
  }
  const cikis = ilan.nereden || ilan.cikisIl || "Çıkış";
  const varis = ilan.nereye || ilan.varisIl || "Açık varış";
  const f = fiyatGorunumu(ilan);
  const kasa = ilan.aracTipi ? (aracTipiAdi(ilan.aracTipi) ?? ilan.aracTipi) : "Tır";
  const parcalar = [
    kasa,
    ilan.tonaj ? `${ilan.tonaj} ton` : null,
    f.ana || "Fiyat için arayın",
  ].filter(Boolean);
  return {
    title: `🚛 ${cikis} → ${varis} | Yük Avcısı`,
    description: `${parcalar.join(" · ")} — İlan detayını gör ve yük sahibini hemen ara.`,
  };
}

export default async function PaylasilanIlanSayfasi({
  params,
}: {
  params: Promise<{ kod: string }>;
}) {
  const { kod } = await params;
  const ilan = await ilaniGetir(kod).catch(() => null);

  if (!ilan) {
    return (
      <div className={`ana min-h-screen bg-[#f4f6fb] ${anaYazi.variable}`}>
        <div className="ana-ic py-12">
          <div className="rounded-[1.5rem] bg-white p-6 text-center shadow-[var(--a-golge)]">
            <p className="text-[18px] font-extrabold text-[var(--a-murekkep)]">Bu yük ilanı artık aktif değil</p>
            <p className="mt-1.5 text-[13.5px] text-[var(--a-ikincil)]">
              İlan verilmiş, kaldırılmış veya bağlantı süresi dolmuş olabilir.
            </p>
            <Link href="/ai/yukler" className="ana-ana-dugme mt-5 inline-flex !min-h-11 !px-6">
              🚛 Güncel Yük İlanlarına Git
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const cikis = ilan.nereden || ilan.cikisIl || "?";
  const varis = ilan.nereye || ilan.varisIl || null;
  const fiyat = fiyatGorunumu(ilan);
  const kasa = ilan.aracTipi ? (aracTipiAdi(ilan.aracTipi) ?? ilan.aracTipi) : null;
  const temizMetin = ilanMetniTemizle(ilan.hamMetin);
  const waMesaj = `Merhaba, ${cikis}${varis ? ` → ${varis}` : ""} yükü duruyor mu?`;
  const waUrl = ilan.telefon ? whatsappMesajUrl(ilan.telefon, waMesaj) : null;

  const rozetler = [
    kasa,
    ilan.aracUzunluk != null ? `${ilan.aracUzunluk.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} m` : null,
    ilan.tonaj ? `${ilan.tonaj} ton` : null,
    ilan.yukTipi || null,
    ilan.firmaAdi || null,
  ].filter(Boolean) as string[];

  return (
    <div className={`ana min-h-screen bg-[#f4f6fb] pb-12 ${anaYazi.variable}`}>
      <HareketKok>
        <header className="ana-ust yuk-ust">
          <div className="ana-ust-zemin" aria-hidden />
          <div className="ana-ic relative pb-2 pt-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Image src="/ana/logo-2.png" alt="" width={40} height={36} className="h-9 w-10 shrink-0" />
                <div className="leading-tight">
                  <p className="text-[16px] font-extrabold tracking-[-0.02em] text-white">Nakliye Defteri</p>
                  <p className="text-[12px] font-semibold text-[#9fb0ff]">Paylaşılan Yük İlanı</p>
                </div>
              </div>
              <Link href="/ai/yukler" className="ana-cam-dugme !min-h-9 !px-3.5 !text-[13px]">
                Tüm Yükler ›
              </Link>
            </div>
            <div className="mt-3">
              <RotaCizgi sol={cikis} sag={varis} />
            </div>
          </div>
        </header>

        <div className="ana-ic relative z-10 mt-3 space-y-3">
          <section className="rounded-[1.4rem] bg-white p-4 shadow-[var(--a-golge)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-[1.25rem] font-extrabold leading-snug text-[var(--a-murekkep)]">
                  {cikis} <span className="text-[#8a90ad]">→</span> {varis ?? "Varış belirtilmemiş"}
                </h1>
                <p className="mt-0.5 text-[12px] text-[var(--a-ikincil)]">
                  Paylaşıldı: {gecenSure(ilan.createdAt)}
                </p>
              </div>
              <div className="text-right">
                {fiyat.ana ? (
                  <p className="text-[1.45rem] font-extrabold leading-none text-[#16a34a]">{fiyat.ana}</p>
                ) : (
                  <p className="text-[14px] font-bold text-[#3b4262]">Fiyat sorulacak</p>
                )}
                {fiyat.tahmin && <p className="mt-1 text-[11.5px] text-[var(--a-ikincil)]">Toplam {fiyat.tahmin}</p>}
              </div>
            </div>

            {rozetler.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {rozetler.map((r) => (
                  <span key={r} className="rounded-full bg-[#eef1fd] px-3 py-1 text-[12.5px] font-bold text-[#3730a3]">
                    {r}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {ilan.telefon ? (
                <a href={`tel:${ilan.telefon}`} className="yuk-yesil">
                  📞 Hemen Ara
                </a>
              ) : (
                <span className="yuk-yesil opacity-40">Telefon yok</span>
              )}
              {waUrl ? (
                <a href={waUrl} target="_blank" rel="noopener noreferrer" className="yuk-yesil">
                  💬 WhatsApp Yaz
                </a>
              ) : (
                <span className="yuk-yesil opacity-40">WhatsApp</span>
              )}
            </div>
            {ilan.telefon && (
              <p className="mt-2 text-center font-mono text-[13.5px] font-bold text-[#3b4262]">
                İrtibat: {ilan.telefon}
              </p>
            )}
          </section>

          {temizMetin && (
            <section className="rounded-[1.4rem] bg-white p-4 shadow-[var(--a-golge)]">
              <p className="text-[13.5px] font-extrabold text-[var(--a-murekkep)]">
                📋 İlanın Tam Açıklaması (Yük Sahibinin Yazdığı)
              </p>
              <p className="mt-2 whitespace-pre-wrap rounded-2xl bg-[#f6f7fb] px-4 py-3 text-[13.5px] leading-relaxed text-[#2b314d]">
                {temizMetin}
              </p>
              {ilan.kaynak?.ad && (
                <p className="mt-2 text-[11.5px] text-[var(--a-ikincil)]">Kaynak: {ilan.kaynak.ad}</p>
              )}
            </section>
          )}

          <Link href="/ai/yukler" className="ana-ana-dugme flex w-full items-center justify-center !min-h-12 !text-[15px]">
            🚛 Diğer Güncel Tır Yüklerini Gör →
          </Link>
        </div>
      </HareketKok>
    </div>
  );
}
