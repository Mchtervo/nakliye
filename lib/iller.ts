import { EK_ILCELER } from "@/lib/ilceler";

export const ILLER = [
  "Adana", "Adıyaman", "Afyonkarahisar", "Ağrı", "Aksaray", "Amasya", "Ankara",
  "Antalya", "Ardahan", "Artvin", "Aydın", "Balıkesir", "Bartın", "Batman",
  "Bayburt", "Bilecik", "Bingöl", "Bitlis", "Bolu", "Burdur", "Bursa",
  "Çanakkale", "Çankırı", "Çorum", "Denizli", "Diyarbakır", "Düzce", "Edirne",
  "Elazığ", "Erzincan", "Erzurum", "Eskişehir", "Gaziantep", "Giresun",
  "Gümüşhane", "Hakkari", "Hatay", "Iğdır", "Isparta", "İstanbul", "İzmir",
  "Kahramanmaraş", "Karabük", "Karaman", "Kars", "Kastamonu", "Kayseri",
  "Kırıkkale", "Kırklareli", "Kırşehir", "Kilis", "Kocaeli", "Konya",
  "Kütahya", "Malatya", "Manisa", "Mardin", "Mersin", "Muğla", "Muş",
  "Nevşehir", "Niğde", "Ordu", "Osmaniye", "Rize", "Sakarya", "Samsun",
  "Siirt", "Sinop", "Sivas", "Şanlıurfa", "Şırnak", "Tekirdağ", "Tokat",
  "Trabzon", "Tunceli", "Uşak", "Van", "Yalova", "Yozgat", "Zonguldak",
] as const;

/**
 * İlçe / semt / sanayi bölgesi / liman adlarının bağlı olduğu il.
 *
 * Yük ilanlarında il adı neredeyse hiç yazılmaz; "Ostim", "Hadımköy",
 * "Çan" gibi yer adları yazılır. Bu tablo olmadan ilan filtrelenemez.
 *
 * İki ilde birden bulunan adlar (Ereğli, Gölbaşı, Pınarbaşı, Yenişehir,
 * Pazar, Yenice, Ovacık...) bilinçli olarak yoktur: yanlış ile bağlamak
 * hiç bağlamamaktan kötüdür.
 */
const TAKMA_ADLAR: Record<string, string> = {
  // --- İstanbul ---
  ist: "İstanbul", "ist avrupa": "İstanbul", "ist anadolu": "İstanbul",
  istanbul: "İstanbul", // yazım garantisi
  tuzla: "İstanbul", orhanlı: "İstanbul", tepeören: "İstanbul",
  pendik: "İstanbul", kurtköy: "İstanbul", kartal: "İstanbul",
  maltepe: "İstanbul", ataşehir: "İstanbul", ümraniye: "İstanbul",
  dudullu: "İstanbul", şerifali: "İstanbul", sancaktepe: "İstanbul",
  sultanbeyli: "İstanbul", çekmeköy: "İstanbul", alemdağ: "İstanbul",
  beykoz: "İstanbul", üsküdar: "İstanbul", kadıköy: "İstanbul",
  kavacık: "İstanbul", hadımköy: "İstanbul", hadimkoy: "İstanbul",
  ikitelli: "İstanbul", ikiteli: "İstanbul", // sık yazım hatası
  esenyurt: "İstanbul", hoşdere: "İstanbul", kıraç: "İstanbul",
  akçaburgaz: "İstanbul", beylikdüzü: "İstanbul", avcılar: "İstanbul",
  ambarlı: "İstanbul", küçükçekmece: "İstanbul", sefaköy: "İstanbul",
  büyükçekmece: "İstanbul", başakşehir: "İstanbul", bağcılar: "İstanbul",
  güneşli: "İstanbul", mahmutbey: "İstanbul", bahçelievler: "İstanbul",
  güngören: "İstanbul", esenler: "İstanbul", bayrampaşa: "İstanbul",
  zeytinburnu: "İstanbul", topkapı: "İstanbul", eyüpsultan: "İstanbul",
  gaziosmanpaşa: "İstanbul", sultangazi: "İstanbul", arnavutköy: "İstanbul",
  silivri: "İstanbul", çatalca: "İstanbul", kağıthane: "İstanbul",
  şişli: "İstanbul", beşiktaş: "İstanbul", sarıyer: "İstanbul",
  maslak: "İstanbul", levent: "İstanbul", halkalı: "İstanbul",
  yenibosna: "İstanbul", seyrantepe: "İstanbul", haramidere: "İstanbul",
  massit: "İstanbul", masit: "İstanbul", // İkitelli Massit
  samandıra: "İstanbul", samandira: "İstanbul",
  oruçreis: "İstanbul", orucreis: "İstanbul", "oruc reis": "İstanbul",
  "beylikduzu sanayi": "İstanbul", "beylikdüzü sanayi": "İstanbul",
  "ikitelli sanayi": "İstanbul", "ikitelli osb": "İstanbul",
  // İlanlarda sık geçen kısaltmalar ("G.O.PAŞA", "B.ÇEKMECE").
  "g o paşa": "İstanbul", "b çekmece": "İstanbul", "k çekmece": "İstanbul",
  "anadolu yakası": "İstanbul", "anadolu yakasi": "İstanbul", "anadolu yaka": "İstanbul",
  "istanbul anadolu": "İstanbul", "ist anad": "İstanbul", "a yakası": "İstanbul", "a yakasi": "İstanbul",
  "avrupa yakası": "İstanbul", "avrupa yakasi": "İstanbul", "avrupa yaka": "İstanbul",
  "istanbul avrupa": "İstanbul", "ist avr": "İstanbul", "istanbul avr": "İstanbul",
  alibeyköy: "İstanbul", kumburgaz: "İstanbul", selimpaşa: "İstanbul", kayaşehir: "İstanbul",
  firuzköy: "İstanbul", taşoluk: "İstanbul", bolluca: "İstanbul", habipler: "İstanbul",
  merter: "İstanbul", davutpaşa: "İstanbul", bahçeşehir: "İstanbul", ıspartakule: "İstanbul",
  ispartakule: "İstanbul", atışalanı: "İstanbul", sultançiftliği: "İstanbul", hasdal: "İstanbul",
  akfırat: "İstanbul", akfirat: "İstanbul", kayışdağı: "İstanbul", içerenköy: "İstanbul",
  esenyalı: "İstanbul", "pendik güzelyalı": "İstanbul", iayosb: "İstanbul", idosb: "İstanbul",
  "des sanayi": "İstanbul", imes: "İstanbul",

  // --- Kocaeli ---
  gebze: "Kocaeli", izmit: "Kocaeli", körfez: "Kocaeli", derince: "Kocaeli",
  dilovası: "Kocaeli", dilovasi: "Kocaeli", çayırova: "Kocaeli",
  darıca: "Kocaeli", gölcük: "Kocaeli", kartepe: "Kocaeli",
  başiskele: "Kocaeli", kandıra: "Kocaeli", karamürsel: "Kocaeli",
  yarımca: "Kocaeli", şekerpınar: "Kocaeli", alikahya: "Kocaeli",
  kullar: "Kocaeli", maşukiye: "Kocaeli", masukiye: "Kocaeli",
  hereke: "Kocaeli", gosb: "Kocaeli", gebkim: "Kocaeli", taysad: "Kocaeli",
  pelitli: "Kocaeli", muallimköy: "Kocaeli", aslanbey: "Kocaeli",
  safiport: "Kocaeli", "dp world": "Kocaeli", evyap: "Kocaeli", evyapport: "Kocaeli",
  "k eli": "Kocaeli",

  // --- Bursa ---
  brs: "Bursa", nilüfer: "Bursa", inegöl: "Bursa", gemlik: "Bursa", mudanya: "Bursa",
  yıldırım: "Bursa", osmangazi: "Bursa", kestel: "Bursa", gürsu: "Bursa",
  karacabey: "Bursa", mustafakemalpaşa: "Bursa", "m kemalpaşa": "Bursa", mkp: "Bursa",
  "bursa kemalpaşa": "Bursa", orhangazi: "Bursa",
  iznik: "Bursa", orhaneli: "Bursa", demirtaş: "Bursa", hasanağa: "Bursa",
  "hasanaga osb": "Bursa", "hasanağa osb": "Bursa",
  kayapa: "Bursa", ovaakça: "Bursa", teknosab: "Bursa", bursaosb: "Bursa",
  nosab: "Bursa", dosab: "Bursa", bosb: "Bursa", "inegöl osb": "Bursa", "kestel osb": "Bursa",
  "gemlik serbest bölge": "Bursa",
  "1 osb": "Bursa", "bursa 1 osb": "Bursa",

  // --- Tekirdağ ---
  çerkezköy: "Tekirdağ", cerkezkoy: "Tekirdağ", çorlu: "Tekirdağ",
  kapaklı: "Tekirdağ", ergene: "Tekirdağ", velimeşe: "Tekirdağ",
  muratlı: "Tekirdağ", malkara: "Tekirdağ", hayrabolu: "Tekirdağ",
  şarköy: "Tekirdağ",
  "marmara ereğlisi": "Tekirdağ", "marmaraereğlisi": "Tekirdağ",
  "cerkezkoy osb": "Tekirdağ", çosb: "Tekirdağ", cosb: "Tekirdağ",
  "velimeşe osb": "Tekirdağ", "avrupa serbest bölge": "Tekirdağ",

  // --- Sakarya ---
  adapazarı: "Sakarya", erenler: "Sakarya", söğütlü: "Sakarya", sogutlu: "Sakarya",
  hendek: "Sakarya", akyazı: "Sakarya",
  karasu: "Sakarya", ferizli: "Sakarya", arifiye: "Sakarya",
  geyve: "Sakarya", pamukova: "Sakarya", sapanca: "Sakarya",
  kaynarca: "Sakarya", "sakarya 1 osb": "Sakarya", "sakarya 2 osb": "Sakarya",

  // --- Balıkesir ---
  bandırma: "Balıkesir", edremit: "Balıkesir", ayvalık: "Balıkesir",
  burhaniye: "Balıkesir", gönen: "Balıkesir", susurluk: "Balıkesir",
  bigadiç: "Balıkesir", dursunbey: "Balıkesir", sındırgı: "Balıkesir",
  savaştepe: "Balıkesir", erdek: "Balıkesir", manyas: "Balıkesir",
  kepsut: "Balıkesir", "havran": "Balıkesir",

  // --- Çanakkale ---
  çan: "Çanakkale", biga: "Çanakkale", gelibolu: "Çanakkale",
  lapseki: "Çanakkale", ezine: "Çanakkale", ayvacık: "Çanakkale",
  bayramiç: "Çanakkale", çardak: "Çanakkale",

  // --- Diğer Marmara ---
  çiftlikköy: "Yalova", altınova: "Yalova", çınarcık: "Yalova",
  bozüyük: "Bilecik", osmaneli: "Bilecik", söğüt: "Bilecik",
  pazaryeri: "Bilecik", keşan: "Edirne", uzunköprü: "Edirne",
  ipsala: "Edirne", havsa: "Edirne", enez: "Edirne",
  lüleburgaz: "Kırklareli", babaeski: "Kırklareli", vize: "Kırklareli",
  pınarhisar: "Kırklareli",
  krklareli: "Kırklareli", kirklareli: "Kırklareli",
  blkesir: "Balıkesir", balikesir: "Balıkesir",
  "guney marmara": "Balıkesir",

  // OSB / liman kısaltmaları (ilanlarda sık)
  "as osb": "Ankara", "bsb osb": "Bursa", "kosb": "Kocaeli",
  "gesbas": "Kocaeli", "tosb": "Kocaeli", "iosb": "İstanbul",
  "iosb i̇kitelli": "İstanbul", "hadimkoy osb": "İstanbul",
  "corlu osb": "Tekirdağ",
  "kayseri osb": "Kayseri", "konya osb": "Konya", "karatay osb": "Konya",
  "aksaray osb": "Aksaray", "kirikkale osb": "Kırıkkale",
  "sivas osb": "Sivas",

  // --- Ankara ---
  ank: "Ankara", ostim: "Ankara", osti: "Ankara", // eksik harf
  ivedik: "Ankara", siteler: "Ankara", batıkent: "Ankara",
  sincan: "Ankara", etimesgut: "Ankara", yenimahalle: "Ankara",
  keçiören: "Ankara", mamak: "Ankara", altındağ: "Ankara",
  çankaya: "Ankara", pursaklar: "Ankara", polatlı: "Ankara",
  kahramankazan: "Ankara", kazan: "Ankara", temelli: "Ankara",
  malıköy: "Ankara", akyurt: "Ankara", elmadağ: "Ankara", çubuk: "Ankara",
  şereflikoçhisar: "Ankara", beypazarı: "Ankara", nallıhan: "Ankara",
  kızılcahamam: "Ankara", haymana: "Ankara", "başkent osb": "Ankara",
  şaşmaz: "Ankara", sasmaz: "Ankara", macunköy: "Ankara",
  "ankara osb": "Ankara", "ostim osb": "Ankara", "ivedik osb": "Ankara",
  "sincan osb": "Ankara", iskitler: "Ankara", gimat: "Ankara", susuz: "Ankara",
  "saray osb": "Ankara", "ankara sarayköy": "Ankara", "sarayköy ankara": "Ankara",
  "anadolu osb": "Ankara", "polatlı osb": "Ankara",

  // --- İç Anadolu ---
  akşehir: "Konya", ilgın: "Konya", seydişehir: "Konya", çumra: "Konya",
  karapınar: "Konya", beyşehir: "Konya", cihanbeyli: "Konya",
  kulu: "Konya", sarayönü: "Konya", kadınhanı: "Konya", selçuklu: "Konya",
  meram: "Konya", karatay: "Konya", büsan: "Konya", busan: "Konya",
  "konya ereğli": "Konya", "ereğli konya": "Konya",
  melikgazi: "Kayseri", kocasinan: "Kayseri", talas: "Kayseri",
  develi: "Kayseri", yahyalı: "Kayseri", incesu: "Kayseri",
  bünyan: "Kayseri", hacılar: "Kayseri", "mimarsinan osb": "Kayseri", "imar sinan osb": "Kayseri",
  sivrihisar: "Eskişehir", çifteler: "Eskişehir", seyitgazi: "Eskişehir",
  mihalıççık: "Eskişehir", mihaliccik: "Eskişehir", alpu: "Eskişehir",
  inönü: "Eskişehir", tepebaşı: "Eskişehir", odunpazarı: "Eskişehir",
  "eskişehir osb": "Eskişehir", "eskisehir osb": "Eskişehir",
  çukurhisar: "Eskişehir", beylikova: "Eskişehir",
  şarkışla: "Sivas", suşehri: "Sivas", gemerek: "Sivas", zara: "Sivas",
  yıldızeli: "Sivas", divriği: "Sivas", kangal: "Sivas",
  sorgun: "Yozgat", yerköy: "Yozgat", boğazlıyan: "Yozgat",
  akdağmadeni: "Yozgat", sarıkaya: "Yozgat",
  yahşihan: "Kırıkkale", delice: "Kırıkkale", keskin: "Kırıkkale",
  "kırıkkale osb": "Kırıkkale",
  kaman: "Kırşehir", mucur: "Kırşehir",
  eskil: "Aksaray", güzelyurt: "Aksaray",
  ürgüp: "Nevşehir", avanos: "Nevşehir", gülşehir: "Nevşehir",
  derinkuyu: "Nevşehir", ulukışla: "Niğde", çamardı: "Niğde",
  ermenek: "Karaman", ayrancı: "Karaman",
  çerkeş: "Çankırı", ilgaz: "Çankırı",
  korgun: "Çankırı", şabanözü: "Çankırı", sabanozu: "Çankırı",

  // --- İzmir ---
  izm: "İzmir", izmir: "İzmir",
  aliağa: "İzmir", nemrut: "İzmir", petkim: "İzmir", torbalı: "İzmir",
  kemalpaşa: "İzmir", menemen: "İzmir", bornova: "İzmir", buca: "İzmir",
  gaziemir: "İzmir", çiğli: "İzmir", karabağlar: "İzmir", konak: "İzmir",
  bayraklı: "İzmir", karşıyaka: "İzmir", alsancak: "İzmir",
  ödemiş: "İzmir", tire: "İzmir", bergama: "İzmir", dikili: "İzmir",
  foça: "İzmir", urla: "İzmir", çeşme: "İzmir", seferihisar: "İzmir",
  menderes: "İzmir", selçuk: "İzmir", kınık: "İzmir", işıkkent: "İzmir",
  iaosb: "İzmir", "atatürk osb": "İzmir", esbaş: "İzmir", esbas: "İzmir",
  pancar: "İzmir", yazıbaşı: "İzmir",

  // --- Ege ---
  akhisar: "Manisa", salihli: "Manisa", turgutlu: "Manisa",
  alaşehir: "Manisa", soma: "Manisa", saruhanlı: "Manisa",
  gördes: "Manisa", demirci: "Manisa", sarıgöl: "Manisa",
  kırkağaç: "Manisa", şehzadeler: "Manisa", yunusemre: "Manisa",
  mosb: "Manisa", "manisa osb": "Manisa", "muradiye osb": "Manisa", "manisa muradiye": "Manisa",
  söke: "Aydın", nazilli: "Aydın", kuşadası: "Aydın", didim: "Aydın",
  çine: "Aydın", germencik: "Aydın", incirliova: "Aydın",
  koçarlı: "Aydın", bozdoğan: "Aydın", sultanhisar: "Aydın",
  efeler: "Aydın",
  çivril: "Denizli", acıpayam: "Denizli", tavas: "Denizli",
  sarayköy: "Denizli", honaz: "Denizli", buldan: "Denizli",
  pamukkale: "Denizli", merkezefendi: "Denizli",
  bodrum: "Muğla", fethiye: "Muğla", marmaris: "Muğla", milas: "Muğla",
  yatağan: "Muğla", ortaca: "Muğla", dalaman: "Muğla",
  köyceğiz: "Muğla", datça: "Muğla", seydikemer: "Muğla",
  menteşe: "Muğla",
  tavşanlı: "Kütahya", simav: "Kütahya", gediz: "Kütahya",
  emet: "Kütahya", altıntaş: "Kütahya", tunçbilek: "Kütahya",
  domaniç: "Kütahya",
  afyon: "Afyonkarahisar", sandıklı: "Afyonkarahisar",
  dinar: "Afyonkarahisar", bolvadin: "Afyonkarahisar",
  emirdağ: "Afyonkarahisar", sinanpaşa: "Afyonkarahisar",
  şuhut: "Afyonkarahisar", iscehisar: "Afyonkarahisar",
  banaz: "Uşak", eşme: "Uşak", sivaslı: "Uşak",

  // --- Akdeniz ---
  alanya: "Antalya", manavgat: "Antalya", serik: "Antalya",
  kumluca: "Antalya", kemer: "Antalya", korkuteli: "Antalya",
  elmalı: "Antalya", gazipaşa: "Antalya", finike: "Antalya",
  döşemealtı: "Antalya", kepez: "Antalya", muratpaşa: "Antalya",
  konyaaltı: "Antalya", aksu: "Antalya",
  tarsus: "Mersin", silifke: "Mersin", erdemli: "Mersin",
  anamur: "Mersin", mut: "Mersin", toroslar: "Mersin",
  mezitli: "Mersin", gülnar: "Mersin", taşucu: "Mersin", içel: "Mersin",
  mtosb: "Mersin", "mersin osb": "Mersin", "mersin serbest bölge": "Mersin", mip: "Mersin",
  seyhan: "Adana", yüreğir: "Adana", çukurova: "Adana", sarıçam: "Adana",
  ceyhan: "Adana", kozan: "Adana", karataş: "Adana", imamoğlu: "Adana",
  pozantı: "Adana", karaisalı: "Adana", yumurtalık: "Adana",
  aosb: "Adana", "adana osb": "Adana", "hacı sabancı osb": "Adana",
  iskenderun: "Hatay", antakya: "Hatay", dörtyol: "Hatay",
  payas: "Hatay", kırıkhan: "Hatay", reyhanlı: "Hatay",
  samandağ: "Hatay", erzin: "Hatay", belen: "Hatay", hassa: "Hatay",
  defne: "Hatay", arsuz: "Hatay", isdemir: "Hatay", mmk: "Hatay",
  limakport: "Hatay", "assan port": "Hatay",
  kadirli: "Osmaniye", düziçi: "Osmaniye", bahçe: "Osmaniye",
  toprakkale: "Osmaniye", tosçelik: "Osmaniye", toscelik: "Osmaniye", "osmaniye osb": "Osmaniye",
  maraş: "Kahramanmaraş", "k maraş": "Kahramanmaraş",
  "kmaraş": "Kahramanmaraş", elbistan: "Kahramanmaraş",
  afşin: "Kahramanmaraş", pazarcık: "Kahramanmaraş",
  türkoğlu: "Kahramanmaraş", göksun: "Kahramanmaraş",
  andırın: "Kahramanmaraş", onikişubat: "Kahramanmaraş",
  dulkadiroğlu: "Kahramanmaraş",
  yalvaç: "Isparta", eğirdir: "Isparta", şarkikaraağaç: "Isparta",
  gelendost: "Isparta", senirkent: "Isparta",
  bucak: "Burdur", gölhisar: "Burdur", yeşilova: "Burdur",
  tefenni: "Burdur",

  // --- Karadeniz ---
  // Not: tek başına "çarşamba" ve "perşembe" haftanın günü olarak her ilanda geçtiği için
  // yanlışlıkla Samsun/Ordu (koridor dışı!) sanılıp gerçek koridor yüklerini eliyordu.
  bafra: "Samsun", "samsun çarşamba": "Samsun", terme: "Samsun", havza: "Samsun",
  vezirköprü: "Samsun", ladik: "Samsun", alaçam: "Samsun",
  tekkeköy: "Samsun", atakum: "Samsun", ilkadım: "Samsun",
  canik: "Samsun", kavak: "Samsun",
  akçaabat: "Trabzon", vakfıkebir: "Trabzon", araklı: "Trabzon",
  sürmene: "Trabzon", arsin: "Trabzon", yomra: "Trabzon",
  beşikdüzü: "Trabzon", maçka: "Trabzon", çarşıbaşı: "Trabzon",
  fatsa: "Ordu", ünye: "Ordu", "ordu perşembe": "Ordu", kumru: "Ordu",
  gölköy: "Ordu", altınordu: "Ordu",
  bulancak: "Giresun", görele: "Giresun", tirebolu: "Giresun",
  espiye: "Giresun", şebinkarahisar: "Giresun", dereli: "Giresun",
  çayeli: "Rize", ardeşen: "Rize", fındıklı: "Rize",
  kalkandere: "Rize", iyidere: "Rize",
  hopa: "Artvin", arhavi: "Artvin", borçka: "Artvin",
  yusufeli: "Artvin", ardanuç: "Artvin", şavşat: "Artvin",
  boyabat: "Sinop", gerze: "Sinop", ayancık: "Sinop", türkeli: "Sinop",
  taşköprü: "Kastamonu", tosya: "Kastamonu", inebolu: "Kastamonu",
  cide: "Kastamonu", daday: "Kastamonu", devrekani: "Kastamonu",
  sungurlu: "Çorum", osmancık: "Çorum", iskilip: "Çorum",
  alaca: "Çorum", mecitözü: "Çorum",
  merzifon: "Amasya", suluova: "Amasya", taşova: "Amasya",
  gümüşhacıköy: "Amasya",
  turhal: "Tokat", erbaa: "Tokat", niksar: "Tokat", zile: "Tokat",
  reşadiye: "Tokat", almus: "Tokat",
  çaycuma: "Zonguldak", filyos: "Zonguldak", devrek: "Zonguldak", alaplı: "Zonguldak",
  "kdz ereğli": "Zonguldak", "karadeniz ereğli": "Zonguldak",
  gökçebey: "Zonguldak", kilimli: "Zonguldak", kozlu: "Zonguldak",
  safranbolu: "Karabük", eskipazar: "Karabük",
  amasra: "Bartın", kurucaşile: "Bartın",
  gerede: "Bolu", mudurnu: "Bolu", mengen: "Bolu", dörtdivan: "Bolu",
  yeniçağa: "Bolu", göynük: "Bolu", seben: "Bolu",
  akçakoca: "Düzce", kaynaşlı: "Düzce", gölyaka: "Düzce",
  çilimli: "Düzce", gümüşova: "Düzce",
  kelkit: "Gümüşhane", şiran: "Gümüşhane", torul: "Gümüşhane",
  demirözü: "Bayburt", aydıntepe: "Bayburt",

  // --- Güneydoğu ---
  antep: "Gaziantep", nizip: "Gaziantep", islahiye: "Gaziantep",
  şahinbey: "Gaziantep", şehitkamil: "Gaziantep", oğuzeli: "Gaziantep",
  nurdağı: "Gaziantep", araban: "Gaziantep",
  "g antep": "Gaziantep",
  urfa: "Şanlıurfa", "ş urfa": "Şanlıurfa", "s urfa": "Şanlıurfa",
  siverek: "Şanlıurfa", viranşehir: "Şanlıurfa",
  birecik: "Şanlıurfa", suruç: "Şanlıurfa", akçakale: "Şanlıurfa",
  ceylanpınar: "Şanlıurfa", harran: "Şanlıurfa", halfeti: "Şanlıurfa",
  bozova: "Şanlıurfa", hilvan: "Şanlıurfa", karaköprü: "Şanlıurfa",
  eyyübiye: "Şanlıurfa", haliliye: "Şanlıurfa",
  "d bakır": "Diyarbakır", "d.bakır": "Diyarbakır",
  ergani: "Diyarbakır", bismil: "Diyarbakır", silvan: "Diyarbakır",
  çermik: "Diyarbakır", çınar: "Diyarbakır", kulp: "Diyarbakır",
  lice: "Diyarbakır", dicle: "Diyarbakır", kayapınar: "Diyarbakır",
  bağlar: "Diyarbakır",
  kızıltepe: "Mardin", nusaybin: "Mardin", midyat: "Mardin",
  derik: "Mardin", savur: "Mardin", mazıdağı: "Mardin",
  // "ömerli" tek başına İstanbul Çekmeköy Ömerli sanayi/lojistik bölgesiyle çakıştığı için Mardin sayılmaz
  artuklu: "Mardin", "mardin ömerli": "Mardin", "çekmeköy ömerli": "İstanbul", "istanbul ömerli": "İstanbul", dargeçit: "Mardin",
  kozluk: "Batman", beşiri: "Batman", sason: "Batman",
  gercüş: "Batman",
  kurtalan: "Siirt", pervari: "Siirt", baykan: "Siirt", şirvan: "Siirt",
  cizre: "Şırnak", silopi: "Şırnak", idil: "Şırnak", uludere: "Şırnak",
  kahta: "Adıyaman", besni: "Adıyaman", gerger: "Adıyaman",
  samsat: "Adıyaman", sincik: "Adıyaman",
  musabeyli: "Kilis", elbeyli: "Kilis", polateli: "Kilis",

  // --- Doğu Anadolu ---
  battalgazi: "Malatya", yeşilyurt: "Malatya", doğanşehir: "Malatya",
  akçadağ: "Malatya", darende: "Malatya", hekimhan: "Malatya",
  arapgir: "Malatya", pütürge: "Malatya",
  kovancılar: "Elazığ", karakoçan: "Elazığ", palu: "Elazığ",
  // "maden" yok: "DÖKME MADEN YÜKLER" Elazığ sanılıyordu (yük cinsi)
  baskil: "Elazığ",
  aşkale: "Erzurum", horasan: "Erzurum", oltu: "Erzurum",
  pasinler: "Erzurum", hınıs: "Erzurum", tortum: "Erzurum",
  yakutiye: "Erzurum", palandöken: "Erzurum", aziziye: "Erzurum",
  tercan: "Erzincan", refahiye: "Erzincan", üzümlü: "Erzincan",
  çayırlı: "Erzincan",
  erciş: "Van", özalp: "Van", muradiye: "Van", gevaş: "Van",
  başkale: "Van", çaldıran: "Van", ipekyolu: "Van", tuşba: "Van",
  bulanık: "Muş", malazgirt: "Muş", varto: "Muş", korkut: "Muş",
  tatvan: "Bitlis", ahlat: "Bitlis", güroymak: "Bitlis",
  hizan: "Bitlis", adilcevaz: "Bitlis",
  patnos: "Ağrı", doğubayazıt: "Ağrı", diyadin: "Ağrı",
  eleşkirt: "Ağrı", tutak: "Ağrı",
  sarıkamış: "Kars", kağızman: "Kars", digor: "Kars", selim: "Kars",
  tuzluca: "Iğdır", aralık: "Iğdır",
  göle: "Ardahan", çıldır: "Ardahan", hanak: "Ardahan",
  posof: "Ardahan",
  yüksekova: "Hakkari", şemdinli: "Hakkari", çukurca: "Hakkari",
  solhan: "Bingöl", karlıova: "Bingöl", adaklı: "Bingöl",
  pertek: "Tunceli", çemişgezek: "Tunceli", mazgirt: "Tunceli",
  // --- Yük ilanında sık geçen mahalle / sanayi bölgesi (başka ilde aynı adı olmayanlar) ---
  esenboğa: "Ankara", elvankent: "Ankara", hasanoğlan: "Ankara",
  tavşancıl: "Kocaeli", tütünçiftlik: "Kocaeli", köseköy: "Kocaeli",
  arslanbey: "Kocaeli", geposb: "Kocaeli",
  kısıkköy: "İzmir", ulukent: "İzmir", ansızca: "İzmir", ayrancılar: "İzmir",
  görükle: "Bursa", akçalar: "Bursa",
  esenkent: "İstanbul", yakuplu: "İstanbul", kemerburgaz: "İstanbul",
  muratbey: "İstanbul", sarıgazi: "İstanbul",
  aydınlı: "İstanbul", aydinli: "İstanbul",
  ferhatpaşa: "İstanbul", ferhatpasa: "İstanbul",
  aydınlıkevler: "Ankara", aydinlikevler: "Ankara",
  eşmekaya: "Aksaray", hotamış: "Konya", mustafabeyli: "Adana",
  // Noktalı / kısa il kısaltmaları ("Ç.KALE", "K.KALE", "B.KESİR", "T.DAĞ", "K.ŞEHİR", "N.ŞEHİR")
  "c kale": "Çanakkale", ckale: "Çanakkale",
  "k kale": "Kırıkkale", kkale: "Kırıkkale",
  "b kesir": "Balıkesir", bkesir: "Balıkesir",
  "t dag": "Tekirdağ", tdag: "Tekirdağ",
  "k sehir": "Kırşehir", ksehir: "Kırşehir",
  "n sehir": "Nevşehir", nsehir: "Nevşehir",
  esk: "Eskişehir", kny: "Konya",
};

/** Unicode small-caps harfleri → düz küçük harf (ᴀɴᴋᴀʀᴀ → ankara). */
const SMALL_CAPS: Record<string, string> = {
  "ᴀ": "a", "ʙ": "b", "ᴄ": "c", "ᴅ": "d", "ᴇ": "e", "ꜰ": "f", "ғ": "f", "ɢ": "g", "ʜ": "h", "ɪ": "i",
  "ᴊ": "j", "ᴋ": "k", "ʟ": "l", "ᴍ": "m", "ɴ": "n", "ᴏ": "o", "ᴘ": "p", "ǫ": "q", "ʀ": "r", "ꜱ": "s",
  "ᴛ": "t", "ᴜ": "u", "ᴠ": "v", "ᴡ": "w", "ʏ": "y", "ᴢ": "z",
};
const SMALL_CAPS_RE = /[ᴀʙᴄᴅᴇꜰғɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ]/gu;

/** Sonucu yalnız girdiye bağlı hesapların belleği; dolunca baştan başlar (bellek sınırlı kalır). */
function hatirla<T>(bellek: Map<string, T>, sinir: number, anahtar: string, hesap: () => T): T {
  const kayitli = bellek.get(anahtar);
  if (kayitli !== undefined) return kayitli;
  const sonuc = hesap();
  if (bellek.size >= sinir) bellek.clear();
  bellek.set(anahtar, sonuc);
  return sonuc;
}
const SADE_BELLEK = new Map<string, string>();
const ILLER_BELLEK = new Map<string, readonly string[]>();
const BITISIK_BELLEK = new Map<string, readonly string[]>();

/**
 * Türkçe normalizasyon:
 * - NFKC (süslü/matematik harfler) + small-caps eşleme + şapkalı ünlü sadeleştirme (Elâzığ, Hakkâri)
 * - Büyük/küçük: OSTİM = ostim
 * - Karakter: Çerkezköy = Cerkezkoy
 * - Ayırıcılar: ankara-istanbul, ANKARA/BOLU → boşluk
 * - Apostrof (iPhone kıvrık kesme ’ dahil): Gebze’den → gebzeden
 */
export function sadelestir(metin: string): string {
  return metin.length > 500 ? sadeHesapla(metin) : hatirla(SADE_BELLEK, 10000, metin, () => sadeHesapla(metin));
}

function sadeHesapla(metin: string): string {
  return metin
    // NFKC: süslü yazı (matematik kalın/italik 𝐀𝐍𝐊𝐀𝐑𝐀, tam genişlik ＡＮＫＡＲＡ) düz harfe döner
    .normalize("NFKC")
    // "🇹🇷MANİSA" veya small-caps "ᴛʀMANİSA" yazımlarında ülke önekini ayır ki "trmanisa" olmasın
    // (small-caps eşlemesinden ÖNCE kalmalı)
    .replace(/🇹🇷/gu, " ")
    .replace(/ᴛʀ(?=[A-ZÇĞİÖŞÜa-zçğıöşü])/gu, " ")
    // Small-caps harfler (ᴀɴᴋᴀʀᴀ) NFKC ile çözülmez: tabloyla düz harfe çevir, birleşen nokta/çentik için yeniden NFC
    .replace(SMALL_CAPS_RE, (ch) => SMALL_CAPS[ch] ?? ch)
    .normalize("NFC")
    .toLocaleLowerCase("tr-TR")
    .replace(/[âä]/g, "a")
    .replace(/[îï]/g, "i")
    .replace(/[ûü]/g, "u")
    .replace(/[ê]/g, "e")
    .replace(/[ôö]/g, "o")
    .replaceAll("ı", "i")
    .replaceAll("ğ", "g")
    .replaceAll("ş", "s")
    .replaceAll("ç", "c")
    // Rota ayırıcıları kelime sınırına
    .replace(/[\/\\|–—_]+/g, " ")
    .replace(/[-→➡➜▶️►>]+/g, " ")
    .replace(/[\u2018\u2019\u02BC''`´]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Tek kelimelik yer adları: "gebze" -> Kocaeli */
const TEK_KELIME = new Map<string, string>();
/** Çok kelimeli yer adları: "kdz eregli" -> Zonguldak. Uzun olan önce denenir. */
const COK_KELIME: { kalip: string; il: string }[] = [];

function yerEkle(ad: string, il: string): void {
  const sade = sadelestir(ad);
  if (!sade) return;
  if (sade.includes(" ")) COK_KELIME.push({ kalip: sade, il });
  else if (!TEK_KELIME.has(sade)) TEK_KELIME.set(sade, il);
}

for (const il of ILLER) yerEkle(il, il);
for (const [takma, il] of Object.entries(TAKMA_ADLAR)) yerEkle(takma, il);
for (const [ilce, il] of Object.entries(EK_ILCELER)) yerEkle(ilce, il);
COK_KELIME.sort((a, b) => b.kalip.length - a.kalip.length);

/**
 * Yer adının alabileceği çekim ekleri. "Ankaradan", "Boluya", "İzmirde"
 * yakalanmalı; ama "Karşı" -> Kars, "Vana" -> Van gibi kazalar olmamalı.
 * Bu yüzden serbest ek değil, sabit bir ek listesi kullanılır.
 */
const EKLER = [
  "dan", "den", "tan", "ten", "ndan", "nden",
  "da", "de", "ta", "te", "nda", "nde",
  "ya", "ye", "na", "ne",
  "yi", "yu", "nyi", "nyu",
  // "Ankaradayım" / "İstanbuldayız" (da+yım kişi eki bitişik)
  "dayim", "deyim", "tayim", "teyim",
  "dayiz", "deyiz", "tayiz", "teyiz",
  "a", "e", // İstanbula, Bursaya (kısa ek; sadece uzun kökte — "i/u" iyelik "pazarı/merkezi" çakışması yapmasın)
];

/** Kelime bir yer adının çekimli hâli mi? ("Gebzeden", "Ankaradan") */
function kokBul(kelime: string): string | null {
  if (TEK_KELIME.has(kelime)) return kelime;

  // Bilinen ek listesi (sondan)
  for (const ek of EKLER) {
    if (!kelime.endsWith(ek)) continue;
    const kok = kelime.slice(0, -ek.length);
    // Tek harfli "-a/-e" eki yalnız >=4 harfli kökte ("vana"/"ista"/"izme" kazalarını önler);
    // >=2 harfli ekler ("-dan/-den/-da/-ya") 3 harfli kökleri de yakalar ("İst'dan", "Ank'dan", "İzm'den", "Çan'dan", "Van'dan", "Brs'dan")
    if (ek.length === 1) {
      if (kok.length >= 4 && TEK_KELIME.has(kok)) return kok;
      continue;
    }
    if (kok.length >= 3 && TEK_KELIME.has(kok)) {
      if (kok === "can" && (ek === "da" || ek === "de")) continue;
      return kok;
    }
  }
  return null;
}

/**
 * "Bor" (Niğde) yalnız rota bağlamında: "Bor - Hasanoğlan", "Bor'dan", "Bordan", "Ankara → Bor".
 * "bor madeni", "bor yükü", "Eti Bor" eşleşmez.
 */
const BOR_ROTA =
  /(?<![\p{L}])(?<!et[iİı]\s)bor(?:\s*[-–—→➡➜>/]|\s*['’]\s*(?:dan|den)(?![\p{L}])|dan(?![\p{L}]))|[-–—→➡➜>]\s*bor(?![\p{L}])/iu;

const EK_DESENI = `(?:${EKLER.join("|")})?`;

/**
 * Çok kelimeli yer kalıbının metinde ilk geçtiği karakter konumu (yoksa -1).
 * Son kelimesi Türkçe çekim eki almış yazımları da yakalar ("ostim osbden", "ikitelli osbye").
 */
function cokKelimeKonum(sade: string, kalip: string): number {
  if (!sade.includes(kalip)) return -1;
  const m = new RegExp(`(^|\\s)(${kalip})${EK_DESENI}(\\s|$)`).exec(sade);
  return m ? m.index + m[1].length : -1;
}

/** Çok kelimeli kalıpların hazır arama ifadeleri: her çağrıda yüzlercesini yeniden kurmak Yük bul'u 20 sn bekletiyordu. */
const COK_KELIME_RE = new Map<string, RegExp>();
function cokKelimeRe(kalip: string): RegExp {
  let re = COK_KELIME_RE.get(kalip);
  if (!re) COK_KELIME_RE.set(kalip, (re = new RegExp(`(^|\\s)(${kalip}${EK_DESENI})(?=\\s|$)`, "g")));
  re.lastIndex = 0;
  return re;
}

/**
 * Serbest metinden il adını bulur. "Ankara Ostim", "Gebze", "Çan", "Ostim OSB'den"
 * girdilerinin hepsi çalışır. Metinde ilk geçen yeri döndürür; bulamazsa null.
 */
export function ilBul(metin: string | null | undefined): string | null {
  if (!metin) return null;
  const sade = sadelestir(metin);
  if (!sade) return null;

  const tek = TEK_KELIME.get(sade);
  if (tek) return tek;
  // Yer alanına tek başına "Bor" yazılmışsa Niğde Bor'dur (serbest metinde bağlam şartı illeriBul'da)
  if (sade === "bor") return "Niğde";

  const ilkIl = illeriBul(metin)[0];
  return ilkIl ?? null;
}

/**
 * Metinde geçen bütün illeri (ilçe ve OSB adları dâhil) METİNDEKİ GEÇİŞ SIRASIYLA döndürür.
 * Eskiden çok kelimeli yerler ("ostim osb") cümle sonundaysa bile en başa yazılıp
 * çıkış/varışı ters çeviriyordu; ayrıca uzun kelimenin içindeki alt dizge ("aydınlıkevler" -> Aydın)
 * yanlış il üretiyordu. Artık yalnız kelime/kalıp sınırında ve gerçek pozisyon sırasıyla çalışır.
 */
export function illeriBul(
  metin: string | null | undefined,
  secenek: { sadeceIlAdi?: boolean } = {}
): string[] {
  if (!metin) return [];
  const sadeceIlAdi = Boolean(secenek.sadeceIlAdi);
  // Aynı ilan satırı bir sayfa açılışında defalarca sorulur. Kopya döner: çağıran diziyi değiştirebilir.
  if (metin.length > 2000) return illeriHesapla(metin, sadeceIlAdi);
  return [...hatirla(ILLER_BELLEK, 5000, (sadeceIlAdi ? "1" : "0") + metin, () => illeriHesapla(metin, sadeceIlAdi))];
}

function illeriHesapla(metin: string, sadeceIlAdi: boolean): string[] {
  const sade = sadelestir(metin);
  if (!sade) return [];

  const adaylar: { poz: number; uz: number; il: string }[] = [];

  for (const { kalip, il } of COK_KELIME) {
    // Ucuz ön eleme: kalıp metinde hiç geçmiyorsa ifade çalıştırılmaz (sonuç aynı)
    if (!sade.includes(kalip)) continue;
    if (sadeceIlAdi && sadelestir(il) !== kalip) continue;
    const re = cokKelimeRe(kalip);
    let m: RegExpExecArray | null;
    while ((m = re.exec(sade)) !== null) {
      const poz = m.index + m[1].length;
      adaylar.push({ poz, uz: m[2].length, il });
    }
  }

  let imlec = 0;
  for (const kelime of sade.split(" ")) {
    const poz = imlec;
    imlec += kelime.length + 1;
    // Bu karakter aralığı çok kelimeli bir yerin parçasıysa ("kdz eregli") tekrar sayma
    if (adaylar.some((a) => poz >= a.poz && poz < a.poz + a.uz)) continue;

    // Niğde Bor: "bor" tek başına bor madeni/yükü olabilir; yalnız rota işaretiyle yazılmışsa ilçe say
    if ((kelime === "bor" || kelime === "bordan") && !sadeceIlAdi && BOR_ROTA.test(metin)) {
      adaylar.push({ poz, uz: kelime.length, il: "Niğde" });
      continue;
    }
    const kok = kokBul(kelime);
    if (kok) {
      const il = TEK_KELIME.get(kok);
      if (il && (!sadeceIlAdi || sadelestir(il) === kok)) {
        adaylar.push({ poz, uz: kelime.length, il });
        continue;
      }
    }
    const bitisik = kelime.length < 8 ? [] : hatirla(BITISIK_BELLEK, 10000, (sadeceIlAdi ? "1" : "0") + kelime, () => bitisikIller(kelime, sadeceIlAdi));
    for (let i = 0; i < bitisik.length; i++) {
      adaylar.push({ poz: poz + i, uz: kelime.length, il: bitisik[i] });
    }
  }

  adaylar.sort((a, b) => a.poz - b.poz || b.uz - a.uz);

  const sirali: string[] = [];
  const gorulen = new Set<string>();
  for (const a of adaylar) {
    if (gorulen.has(a.il)) continue;
    gorulen.add(a.il);
    sirali.push(a.il);
  }
  return sirali;
}

export { cokKelimeKonum };

/** "ankaraistanbul", "bolubursa", "ankaradanizmire" gibi bitişik iki yer adı. */
function bitisikIller(kelime: string, sadeceIlAdi?: boolean): string[] {
  if (kelime.length < 8) return [];
  const sonuc: string[] = [];
  for (const [ad1, il1] of TEK_KELIME) {
    if (ad1.length < 4 || !kelime.startsWith(ad1)) continue;
    if (sadeceIlAdi && sadelestir(il1) !== ad1) continue;
    let kalan = kelime.slice(ad1.length);
    let kok2 = kokBul(kalan);
    if (!kok2) {
      const araEk = kalan.match(/^(?:dan|den|tan|ten)(.+)$/);
      if (araEk) {
        kalan = araEk[1]!;
        kok2 = kokBul(kalan);
      }
    }
    if (!kok2 || kok2.length < 4) continue;
    const il2 = TEK_KELIME.get(kok2);
    if (!il2 || il1 === il2) continue;
    if (sadeceIlAdi && sadelestir(il2) !== kok2) continue;
    sonuc.push(il1, il2);
  }
  return sonuc;
}

/** İlçe/semt takma adı sayısı (ölçüm / Ayarlar). */
export function takmaAdSayisi(): number {
  return Object.keys(TAKMA_ADLAR).length;
}

/** İki konumun aynı ile işaret edip etmediğini söyler. */
export function ayniIlMi(a: string | null, b: string | null): boolean {
  const ilA = ilBul(a);
  const ilB = ilBul(b);
  return Boolean(ilA && ilB && ilA === ilB);
}

/**
 * Rota aramasında metropol havzası.
 * Gebze → Kocaeli kaydedilir; şoför «Ankara→İstanbul» deyince
 * Ankara→Gebze / Kırıkkale→Tuzla da gelsin.
 */
const SEHIR_HAVZA: Record<string, readonly string[]> = {
  İstanbul: ["İstanbul", "Kocaeli", "Tekirdağ", "Yalova"],
  Kocaeli: ["Kocaeli", "İstanbul", "Yalova", "Sakarya"],
  Tekirdağ: ["Tekirdağ", "İstanbul", "Kırklareli"],
  Yalova: ["Yalova", "Kocaeli", "Bursa"],
  Sakarya: ["Sakarya", "Kocaeli", "Düzce"],
  Ankara: ["Ankara", "Kırıkkale"],
  Kırıkkale: ["Kırıkkale", "Ankara"],
  Bursa: ["Bursa", "Yalova"],
};

/** İl + yakın yük havzası (yoksa sadece kendisi). */
export function sehirHavzasi(il: string | null | undefined): string[] {
  if (!il) return [];
  const kanonik = ilBul(il) || il;
  const h = SEHIR_HAVZA[kanonik];
  return h ? [...h] : [kanonik];
}
