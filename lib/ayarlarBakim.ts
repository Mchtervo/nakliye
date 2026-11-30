import { AYAR_ANAHTARLARI } from "@/lib/ayarlar";
import { illeriBul } from "@/lib/iller";
import {
  CIKARILAN_KORIDOR_ILLER,
  koridorIlleriCozumle,
  VARSAYILAN_KORIDOR_ILLER,
} from "@/lib/koridor";
import { anaPrisma, uyeIstemcisi } from "@/lib/prismaAna";
import {
  WEB_SITELER,
  siteKaynaginiGarantiEt,
} from "@/lib/kaynaklar/siteler/kayit";
import {
  bilinenDavetleriYaz,
  eskiWhatsappHasatiniTasi,
} from "@/lib/kaynaklar/whatsapp";

let sonBakim = 0;
let koridorImzaBellek = false;
const KORIDOR_BAKIM_ANAHTAR = "koridor_temizlik_imza";
const KORIDOR_BAKIM_IMZA = "2026-11-30-41il-siki-v1";

async function semadaKoridorAyarTemizle(
  db: Pick<typeof anaPrisma, "ayar">,
  haricSet: Set<string>
): Promise<string[]> {
  const [koridorKayit, ekKayit] = await Promise.all([
    db.ayar.findUnique({ where: { anahtar: AYAR_ANAHTARLARI.aiKoridorIller } }),
    db.ayar.findUnique({ where: { anahtar: AYAR_ANAHTARLARI.aiEkIller } }),
  ]);

  const mevcutListe = koridorKayit?.deger?.trim()
    ? koridorIlleriCozumle(koridorKayit.deger)
    : [...VARSAYILAN_KORIDOR_ILLER];
  const temizKoridor = mevcutListe.filter((il) => !haricSet.has(il));
  const hedefKoridor =
    temizKoridor.length > 0 ? temizKoridor : [...VARSAYILAN_KORIDOR_ILLER];
  const koridorDeger = hedefKoridor.join(",");

  if (koridorKayit?.deger !== koridorDeger) {
    await db.ayar.upsert({
      where: { anahtar: AYAR_ANAHTARLARI.aiKoridorIller },
      create: { anahtar: AYAR_ANAHTARLARI.aiKoridorIller, deger: koridorDeger },
      update: { deger: koridorDeger },
    });
  }

  if (ekKayit?.deger?.trim()) {
    const temizEk = koridorIlleriCozumle(ekKayit.deger).filter(
      (il) => !haricSet.has(il)
    );
    const ekDeger = temizEk.join(", ");
    if (ekKayit.deger !== ekDeger) {
      await db.ayar.update({
        where: { anahtar: AYAR_ANAHTARLARI.aiEkIller },
        data: { deger: ekDeger },
      });
    }
  }

  return hedefKoridor;
}

/**
 * Canlı DB'de Sivas, Çanakkale, Malatya ve Samsun dahil koridor dışı kalıntıları
 * tek seferlik ve kalıcı olarak temizler (hem Ayar hem mevcut YukIlani hem ADAY gruplar).
 */
export async function koridorBakimGaranti(): Promise<void> {
  if (koridorImzaBellek) return;
  try {
    const mevcutImza = await anaPrisma.ayar.findUnique({
      where: { anahtar: KORIDOR_BAKIM_ANAHTAR },
    });
    if (mevcutImza?.deger === KORIDOR_BAKIM_IMZA) {
      koridorImzaBellek = true;
      return;
    }

    const haricSet = new Set<string>(CIKARILAN_KORIDOR_ILLER);
    const aktifKoridor = await semadaKoridorAyarTemizle(anaPrisma, haricSet);
    const koridorSet = new Set<string>(aktifKoridor);

    // Üye şemalarında da eski il kalıntısı varsa temizle
    const uyeler = await anaPrisma.uye
      .findMany({ where: { aktif: true }, select: { id: true } })
      .catch(() => []);
    for (const u of uyeler) {
      await semadaKoridorAyarTemizle(uyeIstemcisi(u.id), haricSet).catch(
        () => null
      );
    }

    // 1) Açıkça koridor dışı veya VARIS olan mevcut ilanları sil (alınmış/seferleşmiş işlere dokunma)
    await anaPrisma.yukIlani.deleteMany({
      where: {
        durum: { notIn: ["YUKE_DONDU", "ALINDI"] },
        OR: [
          { cikisIl: null },
          { cikisIl: { notIn: aktifKoridor } },
          { AND: [{ varisIl: { not: null } }, { varisIl: { notIn: aktifKoridor } }] },
          { koridorTipi: "VARIS" },
        ],
      },
    });

    // 2) varisIl=null olup hamMetin içinde Sivas/Çanakkale/Malatya/Samsun vb. koridor dışı il geçen sızıntıları da sil
    const acikVarislilar = await anaPrisma.yukIlani.findMany({
      where: {
        durum: { notIn: ["YUKE_DONDU", "ALINDI"] },
        varisIl: null,
      },
      select: { id: true, hamMetin: true },
    });
    const sizintiIdler = acikVarislilar
      .filter((x) => illeriBul(x.hamMetin).some((il) => !koridorSet.has(il)))
      .map((x) => x.id);
    if (sizintiIdler.length > 0) {
      await anaPrisma.yukIlani.deleteMany({
        where: { id: { in: sizintiIdler } },
      });
    }

    // 3) Yalnız koridor dışı illere ait ADAY grupları pasife al
    const adayGruplar = await anaPrisma.ilanKaynagi.findMany({
      where: { durum: "ADAY" },
      select: { id: true, ad: true },
    });
    const pasifIdler = adayGruplar
      .filter((g) => {
        const iller = [...new Set(illeriBul(g.ad, { sadeceIlAdi: true }))];
        return iller.length > 0 && !iller.some((il) => koridorSet.has(il));
      })
      .map((g) => g.id);
    if (pasifIdler.length > 0) {
      await anaPrisma.ilanKaynagi.updateMany({
        where: { id: { in: pasifIdler } },
        data: { aktif: false, durum: "PASIF", sonHata: "Koridor dışı il grubu" },
      });
    }

    await anaPrisma.ayar.upsert({
      where: { anahtar: KORIDOR_BAKIM_ANAHTAR },
      create: { anahtar: KORIDOR_BAKIM_ANAHTAR, deger: KORIDOR_BAKIM_IMZA },
      update: { deger: KORIDOR_BAKIM_IMZA },
    });
    koridorImzaBellek = true;
  } catch (e) {
    console.error("[koridor-bakim]", e);
  }
}

/** Ayarlar açılışında saatte en fazla bir kez kaynak senkron bakımı yapar. */
export async function ayarlarBakimGaranti(): Promise<void> {
  await koridorBakimGaranti();
  if (Date.now() - sonBakim <= 60 * 60 * 1000) return;
  sonBakim = Date.now();
  try {
    await Promise.all([
      ...WEB_SITELER.map((s) => siteKaynaginiGarantiEt(s)),
      eskiWhatsappHasatiniTasi().then(() => bilinenDavetleriYaz()),
    ]);
  } catch (e) {
    sonBakim = 0;
    console.error("[ayarlar] bakım", e);
  }
}
