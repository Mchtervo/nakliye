import AyinElemaniKutlama from "@/components/ana/AyinElemaniKutlama";
import TirKartlari from "@/components/ana/TirKartlari";
import { CezaCarki, YarisPisti } from "@/components/ana/Eglence";
import { ayinElemaniOku } from "@/lib/ayinElemani";
import { CEZALAR, eglenceVerisi } from "@/lib/eglence";
import { ayAraligi } from "@/lib/tarih";
import { tirBazliOzet, tirHesabi, tirToplami } from "@/lib/tirOzet";

/** Ana sayfa: bu ay her tırın (şoförün) gelir / gider / kâr / KDV'si + tüm tırların toplamı. */
export default async function TirlarOzeti() {
  const simdi = new Date();
  const { bas, son } = ayAraligi(simdi.getFullYear(), simdi.getMonth() + 1);
  const [tirlar, eleman, eglence] = await Promise.all([
    tirBazliOzet(bas, son).catch(() => []),
    ayinElemaniOku().catch(() => null),
    eglenceVerisi().catch(() => null),
  ]);
  if (tirlar.length === 0) return null;
  // Ayın bugüne kadar geçen günü (bugün dahil, Türkiye saati) → günlük kâr
  const gun = Math.max(1, Number(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Istanbul", day: "numeric" }).format(simdi)) || 1);
  const yaris = tirlar.filter((t) => t.sefer > 0).map((t) => ({ id: t.id, ad: t.sofor || t.etiket, foto: t.soforFoto ?? null, kar: tirHesabi(t).kar }));
  return (
    <>
      {eleman && <AyinElemaniKutlama k={eleman} />}
      {eglence && <YarisPisti tirlar={yaris} />}
      <TirKartlari
        tirlar={tirlar}
        gun={gun}
        toplam={tirlar.length > 1 ? tirToplami(tirlar) : null}
        elemanId={eleman?.rozet ? eleman.aracId : null}
        prensesId={eleman?.rozet ? (eleman.prenses?.aracId ?? null) : null}
        ikinciId={eleman?.rozet ? eleman.ikinciAracId : null}
        eglence={eglence?.tir ?? null}
        maske={eglence?.maske ?? null}
      />
      {eglence?.cark && <CezaCarki cark={eglence.cark} cezalar={CEZALAR} />}
    </>
  );
}
