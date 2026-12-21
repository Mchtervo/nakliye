/**
 * İstanbul yakası.
 * Köprünün bu tarafı (Anadolu: Pendik, Tuzla, Kartal, Gebze hattı) kalır.
 * Köprünün ilerisi (İkitelli, Esenyurt, Bağcılar, Hadımköy) elenir.
 * Sadece "İstanbul" yazılmışsa (ilçe yok) bilinmiyor sayılır, elenmez.
 */
import { illeriBul, sadelestir } from "@/lib/iller";
import { rotaSatiriniBul, rotaSatirSayisi } from "@/lib/kaynaklar/rotaDogrula";

export type IstanbulYaka = "ANADOLU" | "AVRUPA" | "BILINMIYOR";

/**
 * 12.12.2026: Avrupa yakası açılmıştı. 18.12.2026 patron kararı (geri alındı): "Esenyurt, Bağcılar
 * gibi karşı yaka semti yazıyorsa çekme; düz İstanbul yazıyorsa çek." → Avrupa semti ELENİR,
 * ilçesiz "İstanbul" (BILINMIYOR) kalır. Açmak için true yap.
 */
export const AVRUPA_YAKASI_ACIK = false;

/** Anadolu yakası + Gebze hattına yakın semtler (İstanbul iline bağlı). */
const ANADOLU_SEMTLER = [
  "tuzla", "orhanli", "tepeoren", "akfirat", "aydinli", "esenyali", "guzelyali",
  "pendik", "kurtkoy", "kartal", "maltepe", "atasehir", "ferhatpasa", "kayisdagi", "icerenkoy",
  "umraniye", "dudullu", "serifali", "imes", "des sanayi",
  "sancaktepe", "sarigazi", "samandira", "samandıra",
  "sultanbeyli", "cekmekoy", "alemdag", "omerli", "beykoz", "sile",
  "uskudar", "kadikoy", "kavacik", "iayosb", "idosb",
  "ist anadolu", "anadolu yakasi", "anadolu yakası", "istanbul anadolu", "anadolu yaka", "ist anad",
  "a yakasi", "a yakası",
];

/** Avrupa yakası — köprü/tünel geçiş ister. */
const AVRUPA_SEMTLER = [
  "hadimkoy", "hadımkoy", "ikitelli", "ikiteli", "esenyurt", "hosdere",
  "kirac", "akcaburgaz", "beylikduzu", "avcilar", "ambarli",
  "kucukcekmece", "sefakoy", "buyukcekmece", "basaksehir", "bagcilar",
  "gunesli", "mahmutbey", "bahcelievler", "gungoren", "esenler",
  "bayrampasa", "zeytinburnu", "topkapi", "eyupsultan", "gaziosmanpasa",
  "sultangazi", "arnavutkoy", "silivri", "catalca", "kagithane",
  "sisli", "besiktas", "sariyer", "maslak", "levent", "halkali",
  "yenibosna", "seyrantepe", "haramidere", "massit", "masit",
  "orucreis", "oruc reis", "ist avrupa", "avrupa yakasi", "avrupa yakası",
  "g o pasa", "b cekmece", "k cekmece", "istanbul avrupa", "avrupa yaka", "ist avr", "istanbul avr",
  "alibeykoy", "kumburgaz", "selimpasa", "kayasehir", "firuzkoy", "tasoluk", "bolluca",
  "habipler", "merter", "davutpasa", "bakirkoy", "beyoglu", "yakuplu",
  "bahcesehir", "ispartakule", "atisalani", "sultanciftligi", "hasdal", "kemerburgaz",
  // "Eyüp" tek başına kişi adı da olabilir; yalnız il/semt bağlamıyla
  "ist eyup", "istanbul eyup", "eyup sultan", "kucukkoy",
  // 21.12.2026: "İst. Kağthane" yazım hatası Avrupa süzgecinden kaçtı → sık yazım hataları
  "kagthane", "kagitane", "kaghane", "esenyrt", "beylikdz", "basaksehr", "bascelievler", "bahcelevler",
];

const ANADOLU_SADE = ANADOLU_SEMTLER.map(sadelestir).filter(Boolean);
const AVRUPA_SADE = AVRUPA_SEMTLER.map(sadelestir).filter(Boolean);

function semtGeciyorMu(sade: string, semt: string): boolean {
  return new RegExp(`(^|\\s)${semt}(?:dan|den|tan|ten|ndan|nden|da|de|ta|te|ya|ye|na|ne|a|e)?(?=\\s|$)`).test(sade);
}

/** Serbest yer metninden yaka. İlçe yok / sadece il → BILINMIYOR. */
export function istanbulYakaBul(
  yer: string | null | undefined
): IstanbulYaka {
  const sade = sadelestir(yer || "");
  if (!sade) return "BILINMIYOR";

  // "İstanbul Avrupa / Anadolu", "Avrupa ve Anadolu Yakası" gibi her iki yakayı da kapsayan ifadeler
  if (/\bavrupa\b/.test(sade) && /\banadolu\b/.test(sade)) {
    return "BILINMIYOR";
  }

  let anadolu = false;
  let avrupa = false;
  for (const k of ANADOLU_SADE) {
    if (k.length >= 3 && semtGeciyorMu(sade, k)) {
      anadolu = true;
      break;
    }
  }
  for (const k of AVRUPA_SADE) {
    if (k.length >= 3 && semtGeciyorMu(sade, k)) {
      avrupa = true;
      break;
    }
  }
  if (anadolu && !avrupa) return "ANADOLU";
  if (avrupa && !anadolu) return "AVRUPA";
  if (anadolu && avrupa) return "BILINMIYOR"; // çelişki → eleme
  return "BILINMIYOR";
}

/**
 * Köprü geçişli mi?
 * Avrupa yakası (köprünün ilerisi) her zaman elenir.
 * İlçe yazılmamış "İstanbul" elenmez.
 */
export function kopruGecisliMi(
  args: {
    cikisIl?: string | null;
    varisIl?: string | null;
    nereden?: string | null;
    nereye?: string | null;
    /** Verilirse: alanlarda semt yoksa ilanın rota satırına da bakılır ("ANKARA - İSTANBUL ESENYURT"). */
    hamMetin?: string | null;
  },
  koridor?: Iterable<string> | null
): boolean {
  void koridor;
  if (AVRUPA_YAKASI_ACIK) return false;
  const cikisIst = args.cikisIl === "İstanbul";
  const varisIst = args.varisIl === "İstanbul";
  if (!cikisIst && !varisIst) return false;
  const c = cikisIst ? istanbulYakaBul(args.nereden) : "BILINMIYOR";
  const v = varisIst ? istanbulYakaBul(args.nereye) : "BILINMIYOR";
  if (c === "AVRUPA" || v === "AVRUPA") return true;
  if (c === "ANADOLU" || v === "ANADOLU") return false;
  // Model semti atıp yalnız "İstanbul" yazdıysa satırdaki semt belirler
  if (args.hamMetin) {
    const satir = rotaSatiriniBul(args.nereden ?? null, args.nereye ?? null, args.hamMetin);
    if (satir && istanbulYakaBul(satir) === "AVRUPA") return true;
    // Toplu mesajda bloklu yazım ("HALKALI YÜKLEMELİ ⏎ ÇORUM SUNGURLU TESLİM"): öbür ucun geçtiği
    // satırın hemen yanındaki satırlarda Avrupa semti varsa karşı yakadır.
    const satirlar = args.hamMetin.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const digerIl = cikisIst ? args.varisIl : args.cikisIl;
    const anahtar = sadelestir(digerIl ?? "").slice(0, 5);
    if (anahtar && !(cikisIst && varisIst)) {
      const idx = satirlar.findIndex((l) => sadelestir(l).includes(anahtar));
      // Satır zaten iki illi tam rota ise komşu satır başka ilana aittir, bakılmaz
      if (idx >= 0 && new Set(illeriBul(satirlar[idx])).size < 2) {
        const komsular = cikisIst
          ? [satirlar[idx - 1], satirlar[idx - 2]]
          : [satirlar[idx + 1], satirlar[idx + 2]];
        for (const k of komsular) {
          if (!k) continue;
          const y = istanbulYakaBul(k);
          if (y === "AVRUPA") return true;
          if (y === "ANADOLU" || new Set(illeriBul(k)).size > 0) break;
        }
      }
    }
    // Çıkış ve varış ayrı satırlarda ("İZMİR/TORBALI DAN ⏎ İSTANBUL/BÜYÜKÇEKMECE"): tek ilanlık kısa mesajın tamamına bak
    if (
      args.hamMetin.length < 400 &&
      rotaSatirSayisi(args.hamMetin) <= 1 &&
      istanbulYakaBul(args.hamMetin) === "AVRUPA"
    ) {
      return true;
    }
  }
  return false;
}

/** Kayda uygun mu? Avrupa yakası değilse kalır. */
export function yakaKaydaUygunMu(
  args: {
    cikisIl?: string | null;
    varisIl?: string | null;
    nereden?: string | null;
    nereye?: string | null;
    hamMetin?: string | null;
  },
  koridor?: Iterable<string> | null
): boolean {
  return !kopruGecisliMi(args, koridor);
}
