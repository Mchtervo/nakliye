import { ILLER, ilBul, sadelestir } from "@/lib/iller";
import { AVRUPA_YAKASI_ACIK } from "@/lib/istanbulYaka";

export type BolgeKodu =
  | "MARMARA"
  | "IC_ANADOLU"
  | "EGE"
  | "AKDENIZ"
  | "KARADENIZ"
  | "DOGU_ANADOLU"
  | "GUNEYDOGU";

export type Bolge = {
  kod: BolgeKodu;
  ad: string;
  iller: string[];
  /** Grup aramasında kullanılacak ağırlıklı şehirler. */
  merkezler: string[];
};

export const BOLGELER: readonly Bolge[] = [
  {
    kod: "MARMARA",
    ad: "Marmara",
    iller: [
      "Balıkesir", "Bilecik", "Bursa", "Çanakkale", "Edirne", "İstanbul",
      "Kırklareli", "Kocaeli", "Sakarya", "Tekirdağ", "Yalova",
    ],
    merkezler: ["İstanbul", "Bursa", "Kocaeli", "Tekirdağ", "Sakarya", "Balıkesir"],
  },
  {
    kod: "IC_ANADOLU",
    ad: "İç Anadolu",
    iller: [
      "Aksaray", "Ankara", "Çankırı", "Eskişehir", "Karaman", "Kayseri",
      "Kırıkkale", "Kırşehir", "Konya", "Nevşehir", "Niğde", "Sivas", "Yozgat",
    ],
    merkezler: ["Ankara", "Konya", "Kayseri", "Eskişehir", "Aksaray"],
  },
  {
    kod: "EGE",
    ad: "Ege",
    iller: [
      "Afyonkarahisar", "Aydın", "Denizli", "İzmir", "Kütahya", "Manisa",
      "Muğla", "Uşak",
    ],
    merkezler: ["İzmir", "Manisa", "Denizli", "Aydın"],
  },
  {
    kod: "AKDENIZ",
    ad: "Akdeniz",
    iller: [
      "Adana", "Antalya", "Burdur", "Hatay", "Isparta", "Kahramanmaraş",
      "Mersin", "Osmaniye",
    ],
    merkezler: ["Mersin", "Adana", "Antalya", "Hatay"],
  },
  {
    kod: "KARADENIZ",
    ad: "Karadeniz",
    iller: [
      "Amasya", "Artvin", "Bartın", "Bayburt", "Bolu", "Çorum", "Düzce",
      "Giresun", "Gümüşhane", "Karabük", "Kastamonu", "Ordu", "Rize", "Samsun",
      "Sinop", "Tokat", "Trabzon", "Zonguldak",
    ],
    merkezler: ["Samsun", "Trabzon", "Ordu", "Düzce"],
  },
  {
    kod: "DOGU_ANADOLU",
    ad: "Doğu Anadolu",
    iller: [
      "Ağrı", "Ardahan", "Bingöl", "Bitlis", "Elazığ", "Erzincan", "Erzurum",
      "Hakkari", "Iğdır", "Kars", "Malatya", "Muş", "Tunceli", "Van",
    ],
    merkezler: ["Malatya", "Erzurum", "Van", "Elazığ"],
  },
  {
    kod: "GUNEYDOGU",
    ad: "Güneydoğu Anadolu",
    iller: [
      "Adıyaman", "Batman", "Diyarbakır", "Gaziantep", "Kilis", "Mardin",
      "Siirt", "Şanlıurfa", "Şırnak",
    ],
    merkezler: ["Gaziantep", "Şanlıurfa", "Diyarbakır", "Mardin"],
  },
] as const;

export const VARSAYILAN_BOLGELER: BolgeKodu[] = ["IC_ANADOLU", "MARMARA"];

const KOD_HARITASI = new Map<string, Bolge>(BOLGELER.map((b) => [b.kod, b]));

export function bolgeCozumle(ham: string | null | undefined): BolgeKodu[] {
  if (!ham) return [];
  const kodlar = ham
    .split(",")
    .map((p) => p.trim().toUpperCase())
    .filter((p): p is BolgeKodu => KOD_HARITASI.has(p));
  return [...new Set(kodlar)];
}

export function bolgeAdi(kod: BolgeKodu): string {
  return KOD_HARITASI.get(kod)?.ad ?? kod;
}

/** Seçili bölgelerin tüm illeri. Seçim yoksa 81 ilin tamamı döner. */
export function bolgeIlleri(kodlar: BolgeKodu[]): string[] {
  if (kodlar.length === 0) return [...ILLER];
  const iller = new Set<string>();
  for (const kod of kodlar) {
    for (const il of KOD_HARITASI.get(kod)?.iller ?? []) iller.add(il);
  }
  return [...iller];
}

/**
 * Bölgeye komşu olan, bölge dışındaki iller.
 *
 * Sadece bölge illeri alınırsa sınırın hemen ötesindeki yükler kaçıyor:
 * Bursa'da olan bir araç için Kütahya veya Manisa yükü de iştir. Öte
 * yandan tüm Türkiye'yi çözümlemek boşuna token yakıyor.
 */
const BOLGE_KOMSULARI: Record<BolgeKodu, string[]> = {
  // İzmir komşu kaldı (Bursa/Balıkesir için); uzak Akdeniz yok.
  MARMARA: ["Bolu", "Düzce", "Kütahya", "Manisa", "İzmir", "Eskişehir"],
  // Adana/Antalya/Mersin/Malatya komşu DEĞİL — "İç Anadolu" seçince
  // Akdeniz-Doğu yükleri kayda düşmesin.
  IC_ANADOLU: [
    "Bolu", "Kastamonu", "Karabük", "Çorum", "Amasya", "Tokat",
    "Isparta", "Afyonkarahisar", "Kütahya", "Bilecik", "Bursa",
  ],
  EGE: [
    "Balıkesir", "Bursa", "Bilecik", "Eskişehir", "Konya", "Karaman",
    "Isparta", "Burdur", "Antalya", "Çanakkale",
  ],
  AKDENIZ: [
    "Muğla", "Denizli", "Afyonkarahisar", "Konya", "Karaman", "Niğde",
    "Kayseri", "Malatya", "Adıyaman", "Gaziantep", "Şanlıurfa", "Kilis",
    "Uşak",
  ],
  KARADENIZ: [
    "Sakarya", "Kocaeli", "Ankara", "Kırıkkale", "Yozgat", "Sivas",
    "Erzincan", "Erzurum", "Bayburt", "Gümüşhane", "Artvin", "Ardahan",
    "Kastamonu", "Çankırı", "Elazığ", "Bingöl", "Tunceli",
  ],
  DOGU_ANADOLU: [
    "Sivas", "Kayseri", "Kahramanmaraş", "Adıyaman", "Diyarbakır",
    "Batman", "Siirt", "Şırnak", "Mardin", "Gümüşhane", "Bayburt",
    "Trabzon", "Rize", "Artvin", "Giresun", "Ordu", "Tokat",
  ],
  GUNEYDOGU: [
    "Malatya", "Elazığ", "Bingöl", "Muş", "Bitlis", "Van", "Hakkari",
    "Kahramanmaraş", "Osmaniye", "Hatay", "Adana",
  ],
};

/**
 * Çözümlemeye değer il kümesi: seçili bölgeler + komşuları + ek iller.
 * Bölge ve ek il yoksa 81 il döner. (AI prompt kapsamı — geniş.)
 */
export function genisIlKumesi(
  kodlar: BolgeKodu[],
  ekIller: string[] = []
): string[] {
  if (kodlar.length === 0 && ekIller.length === 0) return [...ILLER];
  const iller = new Set<string>();
  if (kodlar.length > 0) {
    for (const il of bolgeIlleri(kodlar)) iller.add(il);
    for (const kod of kodlar) {
      for (const il of BOLGE_KOMSULARI[kod] ?? []) iller.add(il);
    }
  }
  for (const ham of ekIller) {
    const n = ilBul(ham);
    if (n) iller.add(n);
  }
  return [...iller];
}

/**
 * Kayıt / liste filtresi: sadece seçili bölge illeri + ek iller.
 * Komşular (Adana, İzmir…) buraya GİRMEZ — aksi hâlde "İç Anadolu+Marmara"
 * seçince Akdeniz/Ege yükleri de kayda düşüyordu.
 */
export function cekirdekIlKumesi(
  kodlar: BolgeKodu[],
  ekIller: string[] = []
): string[] {
  if (kodlar.length === 0 && ekIller.length === 0) return [...ILLER];
  const iller = new Set<string>(bolgeIlleri(kodlar));
  for (const ham of ekIller) {
    const n = ilBul(ham);
    if (n) iller.add(n);
  }
  return [...iller];
}

/** Bir ilin hangi bölgeye ait olduğunu söyler. */
export function ilinBolgesi(il: string | null | undefined): BolgeKodu | null {
  const normal = ilBul(il);
  if (!normal) return null;
  for (const bolge of BOLGELER) {
    if (bolge.iller.includes(normal)) return bolge.kod;
  }
  return null;
}

/**
 * İlan seçili bölge / ek illere değiyor mu?
 * Kural: en az BİR uç çekirdek bölgede (komşu iller sayılmaz).
 */
export function bolgeyeUyuyorMu(
  kodlar: BolgeKodu[],
  cikisIl: string | null,
  varisIl: string | null,
  ekIller: string[] = []
): boolean {
  if (kodlar.length === 0 && ekIller.length === 0) return true;
  const kapsam = new Set(cekirdekIlKumesi(kodlar, ekIller));
  const cikis = ilBul(cikisIl);
  const varis = ilBul(varisIl);
  return (
    (cikis !== null && kapsam.has(cikis)) ||
    (varis !== null && kapsam.has(varis))
  );
}

// --- Grup keşfi ---------------------------------------------------------

/**
 * Otomatik AKTİF terfi için başlıkta olması gerekenler.
 * Galatasaray/Cimbom gibi alakasız üyelikler buradan elenir;
 * silinmez — PASIF ("Takip edilmiyor") kalır.
 */
const YUK_TERIMLERI = [
  "yuk", "yük", "nakliye", "nakliyat", "nakliyeci", "tir", "tır",
  "lojistik", "kamyon", "dorse", "borsa", "tasima", "taşıma",
  "sevkiyat", "filo", "navlun", "kamyonet", "spot yuk", "arac yuk",
  "ambar", "koop", "kooperatif", "garaj", "tasiyici", "taşıyıcı", "komisyon",
];

/**
 * Nakliye kelimesi geçse de işimize yaramayan gruplar.
 * "Evden eve" ve benzeri şahsi taşımacılık ilanları yük ilanı değildir.
 */
export const ISTENMEYEN_TERIMLER = [
  "evden eve", "ev tasima", "asansorlu", "oto kurtarma", "cekici hizmet",
  "personel tasima", "ogrenci", "emlak", "kripto", "hisse", "forex",
  "bahis", "iddaa", "sohbet", "arkadas", "ifsa", "film", "dizi", "muzik",
  "galatasaray", "cimbom", "fenerbahce", "besiktas", "trabzonspor",
  "futbol", "mac sonucu", "sanal", "escort", "satis grubu", "ikinci el",
  "alisveris", "ilan panosu", "reklam", "sponsor",
];

/**
 * Otomatik katılım RED — başlıkta geçerse ADAY'a alma / katılma.
 * "yük borsası" istisna (aşağıda özel).
 */
const KATILIM_RED_TERIMLER = [
  // Özbek / Rusça Latin
  "yukchilar", "yukchi", "toshkent", "tashkent", "haydovchi", "fura",
  "uzb", "uzbekistan",
  // Eğitim / iş ilanı kirliliği
  "yuksek lisans", "universite", "lisans", "ogrenci", "sinav",
  "yuksek ihtisas", "egitim",
  // Spam
  "bahis", "escort", "kripto", "forex", "bitcoin",
  "evden eve", "ceyiz tasima", "motokurye", "moto kurye",
  // Yurtdışı hat (koridor dışı; "avrupa" ayrı aşağıda Anadolu/Gebze istisnasıyla kontrol edilir!)
  "iran", "irak", "iraq", "azerbaycan", "azerbaijan",
  "gurcistan", "kazakistan", "ozbekistan", "turkmenistan",
  "rusya", "russia", "almanya", "germany",
];

/** Başlıkta geçince öncelik puanı (katılım sırası). Avrupa semt yok. */
const KORIDOR_BASLIK_KELIMELER = [
  "ankara", "istanbul", "gebze", "kocaeli", "bolu", "duzce",
  "sakarya", "kirikkale", "cankiri", "ostim", "tuzla", "pendik",
  "dilovasi", "cayirova", "adapazari", "anadolu", "kartal",
  "maltepe", "umraniye", "dudullu",
  "konya", "bursa", "adana", "mersin", "kayseri", "eskisehir",
  "izmir", "afyon", "manisa", "corum",
  "aksaray", "hatay", "iskenderun",
];

/**
 * Başlıkta geçince KATILMA — 41 illik koridor DIŞI (Doğu / Güneydoğu / Orta-Doğu Karadeniz / Trakya / Sivas / Çanakkale / Malatya / Samsun).
 * Konya, Bursa, Adana, Kayseri, Eskişehir, İzmir, Antalya koridor içindedir — reddedilmez.
 */
const KATILIM_DISI_IL_KELIMELER = [
  // Yalnız Doğu / Güneydoğu / Karadeniz / Trakya yerel grupları (patron 09.12: İzmir, Denizli vb. gruplar İst/Ank yükü de paylaşır, girilir)
  "sivas", "malatya", "samsun",
  "bartin", "karabuk", "kastamonu",
  "elazig", "diyarbakir", "erzurum", "sanliurfa", "trabzon",
  "mardin", "sirnak", "hakkari",
  "edirne", "kirklareli", "tekirdag",
  "ordu", "giresun", "rize", "artvin", "tokat", "amasya", "sinop",
  "gaziantep", "kahramanmaras", "adiyaman", "batman", "siirt", "van", "kars", "agri", "erzincan",
];

const YUK_SADE = YUK_TERIMLERI.map((t) => sadelestir(t));

/**
 * Kelime BAŞINDA nakliye terimi ("yukleri", "nakliyeci" ekli hâl dahil).
 * Kelime içi arama "yüksek lisans", "batırma", "filozof" yakalıyordu.
 * "yuk" ardından s/a gelemez: "yüksek", "YUKA Wholesale", "yukarı" yük terimi değil
 * ("yükü/yükler/yükleme" korunur). "tir" ardından aj/at/e/s/y gelemez: "tiraj", "tirat",
 * "tire", "tiryaki" ("tırlar/tırcı/tırın" korunur).
 */
const YUK_KELIME = new RegExp(
  `(^|\\s)(${[...new Set(YUK_SADE)]
    .map((t) =>
      t === "yuk"
        ? "yuk(?!s|a|i|o)"
        : t === "tir"
          ? "tir(?!aj|at|e|s|y)"
          : t === "filo"
            ? "filo(?!zof)"
            : t.replace(/ /g, "\\s")
    )
    .join("|")})`
);

function yukTerimiVarMi(sade: string): boolean {
  return YUK_KELIME.test(sade);
}

/** Kiril harfi var mı? */
function kirilVarMi(metin: string): boolean {
  return /[\u0400-\u04FF]/.test(metin);
}

function baslikTerimVarMi(sade: string, terim: string): boolean {
  const k = sadelestir(terim);
  if (!k) return false;
  // Kelime sınırı: "dizi" -> "Karadeniz Yıldızı", "iran" -> "Kıran", "irak" -> "Çırak" yanlış eşleşmesin;
  // ayrıca "(REKLAM YASAK / SOHBETSİZ / EVDEN EVE YOK)" kural uyarıları grubu reddettirmesin!
  const re = new RegExp(`(?:^|\\s)(${k})(?:lar|ler|si|su|i|u)?(?=\\s|$)`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(sade)) !== null) {
    const sonrasi = sade.slice(m.index + m[0].length, m.index + m[0].length + 20);
    if (!/^\s*(yasak\w*|yok\w*|olmaz|degil|haric)/.test(sonrasi)) {
      return true;
    }
  }
  return false;
}

/**
 * Katılım öncesi eleme. Sebep dönerse RED — katılma / ADAY oluşturma.
 */
export function katilimRedSebebi(baslik: string): string | null {
  const ham = (baslik || "").trim();
  if (!ham) return "Başlık boş";
  if (kirilVarMi(ham)) return "Kiril harf";

  const sade = sadelestir(ham);

  // borsa — "yük borsası", "nakliye borsası", "lojistik borsası", "tır/kamyon borsası" serbest; finans/hisse borsası RED
  if (
    /\bborsa\w*/.test(sade) &&
    !/\b(yuk|nakliye|nakliyat|lojistik|tir|kamyon|navlun)\s*borsa/.test(sade) &&
    !sade.includes("yukborsa")
  ) {
    return "borsa";
  }

  for (const t of KATILIM_RED_TERIMLER) {
    if (baslikTerimVarMi(sade, t)) return t;
  }

  for (const t of ISTENMEYEN_TERIMLER) {
    if (t === "sohbet" && /\bsohbetsiz\b/.test(sade)) continue;
    if (baslikTerimVarMi(sade, t)) return t;
  }

  // Yalnız koridor dışı yerel grupları reddet; "Ankara - Trabzon" gibi çapraz hat gruplarını (koridor ili de varsa) koru
  const koridorPuani = koridorBaslikOnceligi(ham);
  if (koridorPuani === 0) {
    for (const il of KATILIM_DISI_IL_KELIMELER) {
      if (baslikTerimVarMi(sade, il)) return `koridor dışı il: ${il}`;
    }
  }

  // Avrupa yakası / Hadımköy grubu — koridor Anadolu+Gebze hattı değilse RED
  const avrupaIm = [
    "avrupa yakasi", "avrupa yakası", "hadimkoy", "hadımkoy",
    "ikitelli", "esenyurt", "ambarli", "beylikduzu", "silivri",
  ].some((k) => baslikTerimVarMi(sade, k));
  if (avrupaIm && !AVRUPA_YAKASI_ACIK) {
    const hatIm = [
      "anadolu", "gebze", "kocaeli", "ankara", "bolu", "tuzla",
      "pendik", "dilovasi", "cayirova", "sakarya", "duzce",
    ].some((k) => baslikTerimVarMi(sade, k));
    if (!hatIm) return "avrupa yakası / köprü hattı";
  }

  return null;
}

/** Koridor ili/semt başlıkta → 0..N (katılım önceliği). */
export function koridorBaslikOnceligi(baslik: string): number {
  const sade = sadelestir(baslik);
  if (!sade) return 0;
  let puan = 0;
  for (const k of KORIDOR_BASLIK_KELIMELER) {
    if (sade.includes(k)) puan += 1;
  }
  return puan;
}

/** Başlık otomatik takibe / hasata uygun mu? */
export function yukBasligiMi(baslik: string): boolean {
  const ham = (baslik || "").trim();
  if (ham.length < 3) return false;
  if (katilimRedSebebi(baslik)) return false;
  const sade = sadelestir(ham);
  // "Ğ", emoji-only, anlamsız kısa
  const harf = sade.replace(/[^a-z0-9]+/g, "");
  if (harf.length < 3) return false;
  if (!sade) return false;
  return yukTerimiVarMi(sade);
}

/**
 * Ankara–İstanbul hattı keşif kelimeleri (varsayılan, Ayarlar’dan değiştirilir).
 * Havuzun ~%70’i bu listeden gelir.
 */
export const VARSAYILAN_KESIF_KORIDOR_KELIMELER = [
  // Ana hat Ankara ↔ Gebze / Anadolu İstanbul
  "ankara gebze yük",
  "gebze ankara nakliye",
  "ankara kocaeli yük",
  "kocaeli ankara tır",
  "ankara bolu yük",
  "bolu ankara nakliye",
  "ankara çıkışlı yük",
  "ankara tenteli yük",
  "ankara istanbul nakliye",
  "istanbul ankara tenteli",
  "ankara tuzla yük",
  "tuzla ankara nakliye",
  "pendik ankara yük",
  "ankara pendik nakliye",
  // Yerel hat grupları
  "gebze yük",
  "gebze nakliye",
  "dilovası yük",
  "çayırova nakliye",
  "kocaeli yük",
  "izmit nakliye",
  "bolu yük",
  "bolu nakliye",
  "düzce yük",
  "sakarya nakliye",
  "adapazarı yük",
  "ostim nakliye",
  "ostim yük",
  "ankara yük",
  "kırıkkale yük",
  "çankırı nakliye",
  // Anadolu yakası (Avrupa/Hadımköy yok — köprü geçilmez)
  "tuzla yük",
  "pendik nakliye",
  "anadolu yakası nakliye",
  "istanbul anadolu yük",
  "kartal nakliye",
  "dudullu yük",
];

/** Yeni satır / virgül ayrılmış havuzu temizle. */
export function kesifKelimeleriCozumle(
  ham: string | null | undefined
): string[] {
  if (!ham || !ham.trim()) return [];
  const sonuc: string[] = [];
  const gorulen = new Set<string>();
  for (const p of ham.split(/[\n,;]+/)) {
    const s = p.trim().replace(/\s+/g, " ");
    if (s.length < 3) continue;
    const k = s.toLocaleLowerCase("tr-TR");
    if (gorulen.has(k)) continue;
    gorulen.add(k);
    sonuc.push(s);
  }
  return sonuc;
}

/**
 * Koridor %70 + genel %30 karışık havuz.
 * Dilimde de oran korunur (7+3 blokları).
 */
function havuzKaristir(
  koridor: string[],
  genel: string[],
  koridorOran = 0.85
): string[] {
  const k = [...koridor];
  const g = [...genel];
  if (k.length === 0) return g;
  if (g.length === 0) return k;

  // Genel boyutu koridorun %30’una göre kıs
  const hedefGenel = Math.max(
    1,
    Math.round((k.length * (1 - koridorOran)) / koridorOran)
  );
  const gTrim = g.slice(0, hedefGenel);

  // ~%85 koridor: 8+2 blokları
  const sonuc: string[] = [];
  let ki = 0;
  let gi = 0;
  while (ki < k.length || gi < gTrim.length) {
    for (let i = 0; i < 8 && ki < k.length; i++) sonuc.push(k[ki++]);
    for (let i = 0; i < 2 && gi < gTrim.length; i++) sonuc.push(gTrim[gi++]);
  }
  return sonuc;
}

/**
 * Telegram global aramasında denenecek sorgular.
 * Koridor hattı %85, genel nakliye %15.
 * cron-kesif her turda listeden 20’lik dilim döndürür (sira ile).
 *
 * @param ozelKoridorKelimeler Ayarlar’dan; boşsa VARSAYILAN_KESIF_KORIDOR_KELIMELER
 */
export function aramaSorgulariUret(
  _bolgeKodlari: BolgeKodu[],
  koridorIller: string[] = [],
  ozelKoridorKelimeler?: string[] | null
): string[] {
  const koridorBaz =
    ozelKoridorKelimeler && ozelKoridorKelimeler.length > 0
      ? [...ozelKoridorKelimeler]
      : [...VARSAYILAN_KESIF_KORIDOR_KELIMELER];

  // Koridor illerinden ek sorgular (özel listeye ek)
  for (const il of koridorIller) {
    koridorBaz.push(`${il} yük`);
    koridorBaz.push(`${il} nakliye`);
    koridorBaz.push(`${il} çıkışlı`);
  }

  // Genel havuz küçük tutulur — "Marmara yük" gibi bölge sorguları
  // koridor dışı grup şişiriyordu.
  // 13.12: Telegram araması tek/iki kelimeyle sonuç veriyor ("nakliye" 9 grup, "İstanbul çıkışlı" 0).
  // Genel kelimeler her turda daha çok yer alsın (0.85 → 0.6).
  const genel: string[] = [
    "nakliye",
    "nakliyeciler",
    "nakliyat",
    "tır yük",
    "lojistik yük",
    "yük platformu",
    "nakliye platformu",
    "türkiye nakliye",
    "nakliye ilanları",
    "nakliyeciler sitesi",
    "yük bulma",
    "boş araç",
    "yük ilanları",
    "nakliye yük",
    "tır yük grubu",
    "tenteli yük",
    "komple yük",
    "acil yük",
    "yük paylaşım",
  ];

  const gorulen = new Set<string>();
  const tekil = (liste: string[]) => {
    const out: string[] = [];
    for (const s of liste) {
      const k = s.toLocaleLowerCase("tr-TR");
      if (gorulen.has(k)) continue;
      gorulen.add(k);
      out.push(s);
    }
    return out;
  };

  return havuzKaristir(tekil(koridorBaz), tekil(genel), 0.6);
}

/** Her keşif turunda kaç sorgu (dönüşümlü dilim). */
export const KESIF_TUR_SORGU = 20;

/**
 * Sıra anahtarına göre dönüşümlü 20 sorgu.
 * Aynı ilk 20’nin tekrarlanmasını önler.
 */
export function kesifSorguDilimi(
  tumSorgular: string[],
  sira: number,
  adet = KESIF_TUR_SORGU
): { sorgular: string[]; sonrakiSira: number } {
  if (tumSorgular.length === 0) return { sorgular: [], sonrakiSira: 0 };
  const n = tumSorgular.length;
  const bas = ((sira % n) + n) % n;
  const sorgular: string[] = [];
  const al = Math.min(adet, n);
  for (let i = 0; i < al; i++) {
    sorgular.push(tumSorgular[(bas + i) % n]);
  }
  return { sorgular, sonrakiSira: (bas + al) % n };
}

export type GrupDegerlendirme = {
  uygun: boolean;
  sebep: string;
  bolge: BolgeKodu | null;
};

/**
 * Bulunan bir grubun takip edilmeye değer olup olmadığına karar verir.
 * Başlıkta hem nakliye terimi hem de (bölge seçiliyse) bölgeye ait bir
 * şehir/bölge adı aranır; bölge adı geçmeyen genel yük grupları da kabul
 * edilir çünkü içlerinde her rotadan ilan çıkabiliyor.
 */
export function grubuDegerlendir(
  baslik: string,
  kodlar: BolgeKodu[],
  /** Koridor illeri: bölge seçili olmasa da kapsamda (Zonguldak, Çorum…). */
  ekIller: readonly string[] = []
): GrupDegerlendirme {
  const sade = sadelestir(baslik);
  if (!sade) return { uygun: false, sebep: "Başlık boş", bolge: null };

  const red = katilimRedSebebi(baslik);
  if (red) {
    return { uygun: false, sebep: `RED: ${red}`, bolge: null };
  }

  // Nakliye terimleri ek alabildiği için ("yükleri", "nakliyeci") parça arama.
  const yukVar = yukTerimiVarMi(sade);
  if (!yukVar) {
    return { uygun: false, sebep: "Nakliye terimi yok", bolge: null };
  }

  // Yer adları kelime bazlı aranır; "Van" ile "vantilatör" karışmasın.
  const kelimeler = new Set(sade.split(" "));
  const yerGeciyorMu = (ad: string) =>
    sadelestir(ad)
      .split(" ")
      .every((parca) => kelimeler.has(parca));

  // Koridor illeri açıkça verildiyse (örn. 41 illik ai_koridor_iller),
  // bölge içindeki Sivas/Çanakkale/Tekirdağ gibi çıkarılmış illerin yerel gruplarını kabul etme!
  const secili = kodlar.length > 0 ? kodlar : VARSAYILAN_BOLGELER;
  const izinliIller =
    ekIller.length > 0
      ? new Set(ekIller)
      : new Set([...bolgeIlleri(secili), ...ekIller]);

  for (const kod of secili) {
    const bolge = KOD_HARITASI.get(kod);
    if (!bolge) continue;

    if (yerGeciyorMu(bolge.ad)) {
      return { uygun: true, sebep: `${bolge.ad} grubu`, bolge: kod };
    }
    for (const il of bolge.iller) {
      if (izinliIller.has(il) && yerGeciyorMu(il)) {
        return { uygun: true, sebep: `${il} grubu`, bolge: kod };
      }
    }
  }

  for (const il of ekIller) {
    if (yerGeciyorMu(il)) {
      return { uygun: true, sebep: `${il} grubu`, bolge: ilinBolgesi(il) };
    }
  }

  // Kapsam dışı bir il adı geçiyorsa o bölgenin grubudur, alma.
  const baskaIl = ILLER.some((il) => !izinliIller.has(il) && yerGeciyorMu(il));
  if (baskaIl) {
    return { uygun: false, sebep: "Kapsam dışı bölge", bolge: null };
  }

  // Şehir adı geçmiyorsa genel yük grubudur; bunlar da takibe değer.
  return { uygun: true, sebep: "Genel yük grubu", bolge: null };
}

/** Ankara ↔ İstanbul hattı (Gebze, Kocaeli, Sakarya, Düzce, Bolu dahil) — kullanıcının en çok istediği güzergâh. */
const HAT_IST = /\b(istanbul|ist|gebze|kocaeli|izmit|dilovasi|cayirova|tuzla|pendik|kartal|sakarya|adapazari|duzce|bolu|hendek|kartepe|derince|korfez|darica)\b/;
const HAT_ANK = /\b(ankara|ostim|sincan|kazan|temelli|esenboga|polatli|ivedik|kirikkale)\b/;

/** Mesajda hem Ankara tarafı hem İstanbul–Bolu tarafı geçiyor mu? (grup önceliği için kaba ölçü) */
export function ankaraIstanbulHattiMi(metin: string): boolean {
  const s = sadelestir((metin || "").slice(0, 2500));
  return HAT_IST.test(s) && HAT_ANK.test(s);
}
