import type { AiTercihleri } from "@/lib/ayarlar";
import { aracKoduBul, aracMetniUyuyorMu, standartTirGenislet, tirUzunlukMetre } from "@/lib/arac";
import {
  koridorIlKumesi,
  koridorTipiBelirle,
  koridoraUyuyorMu,
} from "@/lib/koridor";
import { yakaKaydaUygunMu } from "@/lib/istanbulYaka";
import { ilBul } from "@/lib/iller";
import type { KaydedilenIlan } from "@/lib/kaynaklar/kaydet";
import { satirStandartTirMi } from "@/lib/kaynaklar/kaliteKapisi";
import { rotaSatiriniBul, rotaSatirSayisi } from "@/lib/kaynaklar/rotaDogrula";

/**
 * Bildirim + "Şüpheli" sekmesi eşiği.
 * Kayıt eşiği ayrı: GUVEN_MIN_KAYIT = 15 (lib/ai/ilanCozumle).
 * guven 30 → kayda girer, bildirilmez (şüpheli).
 */
export const SUPHE_SINIRI = 50;

type AracBilgisi = {
  aracTipi?: string | null;
  aracTipiKod: string | null;
  tonaj: number | null;
  nereden?: string | null;
  nereye?: string | null;
};

/**
 * Araç uyumu (FAZ 3):
 * - Seçili tipin kabul kelimeleri / kodu
 * - Red tip kelimeleri (frigo, damper, lowbed, kısadorse…) ele
 * - Tipi yazmayan ilan elenmez (belirsiz → sarı uyarı)
 * - hamMetin verilirse yalnızca o rotanın satırı taranır (liste karışmasın)
 */
export function araciUyuyorMu(
  ilan: AracBilgisi,
  tercih: AiTercihleri,
  hamMetin?: string | null
): boolean {
  const satir =
    hamMetin && ilan.nereden && ilan.nereye
      ? rotaSatiriniBul(ilan.nereden, ilan.nereye, hamMetin)
      : null;
  // Tek ilanlık kısa mesajda araç satırı rota satırından ayrı ("📦 Kapalı, Tır").
  // Yük LİSTESİNDE (birden çok rota) tüm metin taranmaz: bir satırdaki "kısa dorse / damper"
  // listedeki bütün yükleri eliyordu (24.11: "Ankara-Çorum 13 60 tır", aynı mesajda
  // "Ankara-Giresun kısa dorse" var diye elendi).
  const kisaTekIlan =
    hamMetin && hamMetin.length < 400 && rotaSatirSayisi(hamMetin) <= 1 ? hamMetin : null;
  // Metinde araç hiç yazmıyorsa modelin tahmini ("kamyonet") eleme sebebi olmaz.
  const aracYazmiyor =
    kisaTekIlan !== null && !aracKoduBul(kisaTekIlan) && !tirUzunlukMetre(kisaTekIlan);
  const birlesik = [ilan.aracTipi, satir, kisaTekIlan].filter(Boolean).join(" ");
  const kod =
    ilan.aracTipiKod ||
    aracKoduBul(ilan.aracTipi) ||
    (satir ? aracKoduBul(satir) : null);

  // Yalnız standart tır arayan için: ilanın kendi satırı tırı kabul ediyorsa listeden bulaşan etiket elemez
  const standartTirArar = tercih.aracTipleri.includes("TENTELI") && !tercih.aracYalniz;
  const satirTir =
    standartTirArar && hamMetin ? satirStandartTirMi(hamMetin, satir, [ilBul(ilan.nereden), ilBul(ilan.nereye)]) : false;

  if (
    !aracYazmiyor &&
    !satirTir &&
    !aracMetniUyuyorMu(birlesik || ilan.aracTipi, kod, tercih.aracTipleri, tercih.aracYalniz)
  ) {
    return false;
  }
  if (tercih.maxTonaj && ilan.tonaj && ilan.tonaj > tercih.maxTonaj) {
    return false;
  }
  return true;
}

/**
 * Kullanıcıyı gerçekten ilgilendiren ilanları seçer (bildirim).
 * DonusTalebi eşleşmesi her zaman ilgili.
 * VARIS (koridorTipi) bildirim GELMEZ — sadece Dönüş sekmesinde.
 * Koridor TAM: HEM çıkış HEM varış listede.
 */
export function ilgiliMi(ilan: KaydedilenIlan, tercih: AiTercihleri): boolean {
  // Dönüş koridor (sadece varış) — panelde var, push yok
  if (ilan.koridorTipi === "VARIS") return false;
  if (ilan.guvenSkoru < SUPHE_SINIRI) return false;
  if (!araciUyuyorMu(ilan, tercih, ilan.hamMetin)) return false;
  if (
    !yakaKaydaUygunMu(
      {
        cikisIl: ilan.cikisIl,
        varisIl: ilan.varisIl,
        nereden: ilan.nereden,
        nereye: ilan.nereye,
      },
      tercih.koridorIller
    )
  ) {
    return false;
  }
  if (
    !koridoraUyuyorMu(tercih.koridorIller, ilan.cikisIl, ilan.varisIl, tercih.seferCikisIller)
  ) {
    return false;
  }
  if (ilan.donusTalebiId) return true;

  const komple = ilan.ucret;
  if (tercih.minUcret && komple !== null && komple < tercih.minUcret) {
    return false;
  }

  const sehir = ilBul(tercih.sehir) ?? tercih.anaUs;
  if (sehir && (ilan.cikisIl === sehir || ilan.varisIl === sehir)) {
    return true;
  }

  for (const rota of tercih.rotalar) {
    const [a, b] = rota.split(/[->→]+/).map((p) => ilBul(p));
    if (!a) continue;
    if (b) {
      if (ilan.cikisIl === a && ilan.varisIl === b) return true;
    } else if (ilan.cikisIl === a || ilan.varisIl === a) {
      return true;
    }
  }

  // Koridora uyuyorsa (yukarıda geçti) şehir/rota daraltması yoksa göster.
  if (!sehir && tercih.rotalar.length === 0) return true;

  // Şehir/rota girilmiş ama uymuyor — yine de koridor içiyse göster.
  return true;
}

export function ilgilileriSuz(
  ilanlar: KaydedilenIlan[],
  tercih: AiTercihleri
): KaydedilenIlan[] {
  return ilanlar.filter((i) => ilgiliMi(i, tercih));
}

/**
 * Aynı tercihlerin veritabanı karşılığı. Liste sayfası binlerce satırı
 * belleğe çekmesin diye süzme sorguda yapılır.
 */
/** Yük ekranı ve site ilanı bildirimi. Şüpheli eşiği (50) bundan ayrı. */
export const LISTE_GUVEN = 40;

/**
 * Site ilanı yük ekranına ve bildirime girer:
 * iki uç da hatta, İstanbul ucu köprünün bu tarafında.
 */
export function webIlanGorunurMu(
  ilan: {
    guvenSkoru: number;
    cikisIl?: string | null;
    varisIl?: string | null;
    nereden?: string | null;
    nereye?: string | null;
  },
  tercih: AiTercihleri
): boolean {
  if (ilan.guvenSkoru < LISTE_GUVEN) return false;
  const tip = koridorTipiBelirle(tercih.koridorIller, ilan.cikisIl, ilan.varisIl, tercih.seferCikisIller);
  if (tip !== "TAM" && !(tip === "CIKIS" && !ilan.varisIl)) return false;
  return yakaKaydaUygunMu(
    {
      cikisIl: ilan.cikisIl,
      varisIl: ilan.varisIl,
      nereden: ilan.nereden,
      nereye: ilan.nereye,
    },
    tercih.koridorIller
  );
}

/**
 * Liste sayfası filtresi.
 * Skor 40+ yeter (50 altı eskiden paneli boşaltıyordu; şüpheli sekmesi ayrı).
 * İki uç da hattın içindeyse çıkar. Doğu varışı listelenmez.
 */
/** Yöneticinin araç kuralıyla elenip "Şüpheli"ye yazılan ilanlar (başka araçlara uyabilir). */
export const ARAC_ELENDI_ONEK = "[araç tipi] ";

/**
 * Listede görünmeyen durumlar. Üye için araç kuralıyla elenenler hariç tutulmaz:
 * ortak ilanı yöneticinin tırına uymadığı için elenmiş olabilir, üyenin aracına uyar.
 * (Üye listesinde üyenin kendi araç süzgeci ayrıca uygulanır.)
 */
/** Tek havuz (patron 11.12): üye ve yönetici aynı ilanları görür; elenen ilan kimseye çıkmaz. */
export function gorunurDurumKosulu(_uye: boolean) {
  return { durum: { notIn: ["ARSIV", "ELENDI"] } };
}

/** Araç tipi süzgeci (belirsiz / kodsuz / düz tır ilan geçer). Seçim yoksa koşul yok. */
export function aracKosulu(tercih: AiTercihleri) {
  if (tercih.aracTipleri.length === 0) return {};
  const etkin = tercih.aracYalniz ? tercih.aracTipleri : standartTirGenislet(tercih.aracTipleri);
  return {
    OR: [{ aracTipiKod: null }, { aracTipiKod: { in: etkin as string[] } }],
  };
}

export function tercihKosulu(
  tercih: AiTercihleri,
  secenek: { webDahil?: boolean } = {}
) {
  const kosullar: Record<string, unknown>[] = [
    { guvenSkoru: { gte: LISTE_GUVEN } },
  ];
  if (!secenek.webDahil) kosullar.push(webKaynakHaricKosulu());

  if (tercih.aracTipleri.length > 0) kosullar.push(aracKosulu(tercih));
  if (tercih.maxTonaj) {
    kosullar.push({ OR: [{ tonaj: null }, { tonaj: { lte: tercih.maxTonaj } }] });
  }

  const iller = koridorIlKumesi(tercih.koridorIller);
  if (iller.length > 0) {
    kosullar.push(
      { cikisIl: { in: [...iller, ...tercih.seferCikisIller] } },
      { varisIl: { in: iller } },
    );
  } else {
    kosullar.push({ cikisIl: { not: null } }, { varisIl: { not: null } });
  }
  kosullar.push({ OR: [{ koridorTipi: null }, { koridorTipi: "TAM" }] });

  return { AND: kosullar };
}

/** YukIlani: WEB kaynaklı kayıtları ana akıştan çıkar. */
export function webKaynakHaricKosulu() {
  return {
    OR: [
      { kaynakId: null },
      { kaynak: { tur: { not: "WEB" } } },
    ],
  };
}
