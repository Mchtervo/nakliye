/**
 * Ankara–İstanbul koridoru: AI prompt + sunucu filtresi aynı liste.
 * Panelden (`ai_koridor_iller`) genişletilir/daraltılır.
 */
import { ilBul, illeriBul } from "@/lib/iller";

/**
 * Çalışılan bölge (41 il):
 * İç Anadolu (Sivas hariç) + Batı Karadeniz + Marmara (Trakya ve Çanakkale hariç)
 * + Ege + Mersin–Hatay–Antalya hattı.
 * Doğu, Güneydoğu, Orta/Doğu Karadeniz (Samsun vb.), Sivas, Malatya, Çanakkale ve Trakya yok.
 * İstanbul'un Avrupa yakası bu listeye rağmen ayrıca elenir (istanbulYaka).
 */
export const VARSAYILAN_KORIDOR_ILLER: readonly string[] = [
  // İç Anadolu (Sivas hariç)
  "Ankara", "Kırıkkale", "Çankırı", "Kırşehir", "Yozgat", "Aksaray", "Eskişehir",
  "Konya", "Kayseri", "Niğde", "Karaman",
  // Batı Karadeniz (Ankara–İstanbul yolu ve yakını)
  "Bolu", "Düzce", "Zonguldak", "Çorum",
  // Marmara (Trakya ve Çanakkale hariç)
  "İstanbul", "Kocaeli", "Sakarya", "Bilecik", "Bursa", "Balıkesir",
  // Ege
  "Afyonkarahisar", "Kütahya", "Uşak", "Manisa", "İzmir", "Aydın", "Muğla",
  // Akdeniz
  "Mersin", "Adana", "Osmaniye", "Hatay", "Antalya", "Isparta", "Burdur",
] as const;

/** Kullanıcının kesin olarak hariç tuttuğu iller (canlı DB bakımında da temizlenir). */
export const CIKARILAN_KORIDOR_ILLER = [
  "Sivas",
  "Çanakkale",
  "Malatya",
  "Samsun",
  "Bartın", // 06.12.2026 kullanıcı isteği: dönüş yükü çıkmıyor
  "Karabük",
  "Kastamonu",
  "Yalova", // 06.12.2026: kullanıcı istemiyor (geliş/gidiş)
  "Nevşehir",
  "Denizli",
] as const;

/** Virgüllü / satırlı ham metinden geçerli il listesi. */
export function koridorIlleriCozumle(
  ham: string | null | undefined
): string[] {
  if (ham === undefined || ham === null) {
    return [...VARSAYILAN_KORIDOR_ILLER];
  }
  const trim = ham.trim();
  // Boş string = bilerek tüm Türkiye (nadir); panel uyarı verir.
  if (trim === "") return [];

  const sonuc: string[] = [];
  for (const p of trim.split(/[,\n;]/)) {
    const il = ilBul(p.trim());
    if (il && !sonuc.includes(il)) sonuc.push(il);
  }
  return sonuc;
}

/** Tercihten koridor kümesi. Ayar yoksa varsayılan 8 il. */
export function koridorIlKumesi(
  koridorIller: string[] | null | undefined
): string[] {
  if (koridorIller === undefined || koridorIller === null) {
    return [...VARSAYILAN_KORIDOR_ILLER];
  }
  if (koridorIller.length === 0) return [];
  return [...koridorIller];
}

/**
 * Koridor sınıflandırması:
 * - TAM   = çıkış VE varış koridorda → bildirim + Yeni sekmesi
 * - VARIS = sadece varış koridorda (Elazığ→Ankara) → Dönüş sekmesi, bildirim yok
 * - CIKIS = çıkış koridorda, varış dışarıda (Bolu→Samsun) veya belirsiz → kaydet;
 *           panelde sadece varışı bilinenler listelenir
 * - DISI  = ikisi de dışarıda → kaydetme
 */
export type KoridorTipi = "TAM" | "VARIS" | "CIKIS" | "DISI";

export function koridorTipiBelirle(
  koridorIller: string[] | Set<string> | null | undefined,
  cikisIl: string | null | undefined,
  varisIl: string | null | undefined,
  /** Açık seferin boşaltma çevresi: koridor dışı olsa da YALNIZ çıkış olarak kabul (varış yine koridorda olmalı) */
  yalnizCikis: readonly string[] = []
): KoridorTipi {
  const kapsam =
    koridorIller instanceof Set
      ? koridorIller
      : new Set(koridorIlKumesi(koridorIller));
  if (kapsam.size === 0) return "TAM"; // filtre kapalı
  const cikis = ilBul(cikisIl);
  const varis = ilBul(varisIl);
  if (!cikis && !varis) return "DISI";
  // Varış yok: koridor çıkışlı yükleme ilanı
  if (cikis && !varis) return kapsam.has(cikis) ? "CIKIS" : "DISI";
  if (!cikis && varis) return kapsam.has(varis) ? "VARIS" : "DISI";
  const cOk = kapsam.has(cikis!) || (kapsam.has(varis!) && yalnizCikis.includes(cikis!));
  const vOk = kapsam.has(varis!);
  if (cOk && vOk) return "TAM";
  if (vOk) return "VARIS";
  if (cOk) return "CIKIS";
  return "DISI";
}

/** HEM çıkış HEM varış koridorda mı? (bildirim / Yeni sekmesi) */
export function koridoraUyuyorMu(
  koridorIller: string[],
  cikisIl: string | null | undefined,
  varisIl: string | null | undefined,
  yalnizCikis: readonly string[] = []
): boolean {
  return koridorTipiBelirle(koridorIller, cikisIl, varisIl, yalnizCikis) === "TAM";
}

/**
 * Kayda alınır mı?
 * AGENTS.md kuralı: HEM çıkış HEM varış belli olmalı ve ikisi de koridorda yer almalıdır (`TAM`).
 * Varışı belirsiz ("varış yok" / `CIKIS`) veya tek ucu koridor dışı / yurt dışı olan ilanlar kayda alınmaz.
 */
export function koridorKaydaAlinirMi(
  koridorIller: string[] | Set<string> | null | undefined,
  cikisIl: string | null | undefined,
  varisIl: string | null | undefined,
  yalnizCikis: readonly string[] = []
): boolean {
  if (!ilBul(cikisIl) || !ilBul(varisIl)) return false;
  return koridorTipiBelirle(koridorIller, cikisIl, varisIl, yalnizCikis) === "TAM";
}

/** Çok noktalı uçlarda ("Gebze + Çorlu") tek bir koridor dışı il bile var mı? Çıkış ucunda sefer çevresi serbesttir. */
export function ucundaKoridorDisiIlVarMi(
  kapsam: Set<string>,
  nereden: string | null | undefined,
  nereye: string | null | undefined,
  yalnizCikis: readonly string[] = []
): boolean {
  return (
    illeriBul(nereden).some((il) => !kapsam.has(il) && !yalnizCikis.includes(il)) ||
    illeriBul(nereye).some((il) => !kapsam.has(il))
  );
}

/** Panel placeholder / doğrulama için. */
export function bilinenIlMi(ad: string): boolean {
  return ilBul(ad) !== null;
}
