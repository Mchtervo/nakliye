import { prisma } from "@/lib/prisma";
import { aktifBaglam } from "@/lib/baglam";
import { anaPrisma } from "@/lib/prismaAna";
import { uyeIlanDurumlari, yuklerAcikMi } from "@/lib/uyeIlan";
import { kisiselEngelliler, numaraAnahtari, yanlisNumaralar } from "@/lib/kaynaklar/yanlisNumara";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { kurustanGiris, tlYaz } from "@/lib/para";
import { aiTercihleriOku } from "@/lib/ayarlar";
import { koridorBakimGaranti } from "@/lib/ayarlarBakim";
import { koridorIlKumesi } from "@/lib/koridor";
import { aiKapaliMi, aiKullanilabilir } from "@/lib/ai/istemci";
import { aracTipiAdi, kucukAracYukuMu } from "@/lib/arac";
import { ilBul, sadelestir, sehirHavzasi } from "@/lib/iller";
import { ilanPaylasYolu } from "@/lib/ilanPaylas";
import { yemIlanMi } from "@/lib/kaynaklar/onFiltre";
import { parcaYukMu } from "@/lib/kaynaklar/parcaYuk";
import { rotaSatiriniBul, rotaSatirSayisi } from "@/lib/kaynaklar/rotaDogrula";
import { ilanYurtDisiMi } from "@/lib/kaynaklar/yurtDisi";
import { ARAC_ELENDI_ONEK, LISTE_GUVEN, SUPHE_SINIRI, aracKosulu, araciUyuyorMu, gorunurDurumKosulu, tercihKosulu, webKaynakHaricKosulu } from "@/lib/kaynaklar/filtre";
import YukBulGorunum from "@/components/yuk/YukBulGorunum";
import type { RotaCip } from "@/components/yuk/AramaTepsisi";
import { fiyatAkliDisiMi } from "@/lib/ai/ilanCozumle";
import {
  hatAnahtar,
  hatOrtalamalariYukle,
  karHesapla,
  karOzetYazi,
} from "@/lib/karHesap";
import { panelTazeSinir, solukMu, yeniIlanSinir } from "@/lib/ilanTazelik";
import { gorusmeSatiri } from "@/lib/kaynaklar/waGorusme";
import { daemonSorunlari, eslemeKodu } from "@/lib/kaynaklar/daemonNabiz";
import { whatsappYeniKodIste } from "@/app/ai-actions";
import WaQr from "@/components/yuk/WaQr";
import type { Prisma } from "@prisma/client";
import { aracHatModu, aracMerkezi, aracYonleri, hatYonleri, konumKosulu } from "@/lib/konum";
import { TELEFON_KONUM_CEREZI } from "@/lib/telefonKonum";
import { yakaKaydaUygunMu } from "@/lib/istanbulYaka";
import { cevreKm, merkezAdi, yakinCevredeMi, yakinlikKademesi, yakinlikYazisi, yuklemeYakinligi, type Merkez } from "@/lib/yakinlik";

/** Yakın çevre için aday çıkış illeri (il merkezi km); asıl süzme ilçe mesafesiyle */
const ADAY_IL_KM = 110;
import { aktifYolculuklar, yakinIller } from "@/lib/donus";

export const dynamic = "force-dynamic";

/** Üyede: dönüş eşleştirmesi ve şüpheli kutusu yöneticinin işi */
const UYE_SEKMELERI = ["YENI", "ILGILENIYOR", "HEPSI"];

const SEKMELER = [
  { kod: "YENI", ad: "Yeni" },
  { kod: "ILGILENIYOR", ad: "Takip" },
  { kod: "DONUS", ad: "Dönüş" },
  { kod: "HEPSI", ad: "Hepsi" },
  { kod: "SUPHELI", ad: "Şüpheli" },
] as const;

const DORT_SAAT_MS = 4 * 60 * 60 * 1000;

const VARSAYILAN_CIPLER: RotaCip[] = [
  { etiket: "Ankara", nereden: "Ankara", nereye: "" },
  { etiket: "İstanbul", nereden: "İstanbul", nereye: "" },
  { etiket: "Kocaeli / Gebze", nereden: "Kocaeli", nereye: "" },
  { etiket: "Bursa", nereden: "Bursa", nereye: "" },
  { etiket: "İzmir", nereden: "İzmir", nereye: "" },
  { etiket: "Konya", nereden: "Konya", nereye: "" },
  { etiket: "Mersin", nereden: "Mersin", nereye: "" },
  { etiket: "Adana", nereden: "Adana", nereye: "" },
];


function iyiIsMi(ilan: {
  sonGorulme: Date;
  guvenSkoru: number;
  ucret: number | null;
  fiyatTon: number | null;
}): boolean {
  const taze = Date.now() - ilan.sonGorulme.getTime() < DORT_SAAT_MS;
  const fiyatVar =
    (ilan.ucret !== null && ilan.ucret > 0) ||
    (ilan.fiyatTon !== null && ilan.fiyatTon > 0);
  return taze && ilan.guvenSkoru >= 70 && fiyatVar;
}

function rotaCipleri(rotalar: string[]): RotaCip[] {
  const sonuc: RotaCip[] = [];
  const gorulen = new Set<string>();
  const ekle = (c: RotaCip) => {
    const k = `${c.nereden}|${c.nereye}`.toLocaleLowerCase("tr-TR");
    if (gorulen.has(k)) return;
    gorulen.add(k);
    sonuc.push(c);
  };
  for (const c of VARSAYILAN_CIPLER) ekle(c);
  for (const r of rotalar) {
    const parca = r
      .split(/[->→]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parca.length < 2) continue;
    const a = ilBul(parca[0]) || parca[0];
    const b = ilBul(parca[1]) || parca[1];
    ekle({ etiket: `${a}→${b}`, nereden: a, nereye: b });
  }
  return sonuc.slice(0, 10);
}

function sekmeHref(
  kod: string,
  nereden: string,
  nereye: string,
  arsiv = false
): string {
  if (kod === "MUSTERI") return "/ai/musteriler";
  const p = new URLSearchParams();
  p.set("sekme", kod);
  if (nereden) p.set("nereden", nereden);
  if (nereye) p.set("nereye", nereye);
  if (arsiv) p.set("arsiv", "1");
  return `/ai/yukler?${p.toString()}`;
}

export default async function AiYuklerSayfasi({
  searchParams,
}: {
  searchParams: Promise<{
    sekme?: string;
    id?: string;
    nereden?: string;
    nereye?: string;
    arsiv?: string;
    /** 1: araç konumu filtresi olmadan tüm koridor */
    her?: string;
    /** 1: yalnız araç konumunun çevresinden çıkanlar */
    yakin?: string;
  }>;
}) {
  const sp = await searchParams;
  // Parametresiz açılışta (menüden / geri dönüşte) son yapılan aramaya dön
  if (Object.keys(sp).length === 0) {
    const son = (await cookies()).get("yb_arama")?.value;
    if (son) {
      const q = new URLSearchParams(son);
      const temiz = new URLSearchParams();
      for (const k of ["sekme", "nereden", "nereye"]) { const d = q.get(k); if (d) temiz.set(k, d.slice(0, 60)); }
      if (temiz.get("nereden") || temiz.get("nereye")) redirect(`/ai/yukler?${temiz.toString()}`);
    }
  }
  // Üye: ilanlar ortak listeden (ana şema) salt okunur gelir; takip/gizleme
  // üyenin kendi defterinde. Yöneticinin ilan durumları, görüşmeleri, Telegram
  // kimlikleri üyeye geçmez.
  await koridorBakimGaranti();
  const uye = (await aktifBaglam()).uyeId !== null;
  // Üye yükleri kapattıysa: ayarlardan açabileceği yere gönder
  if (uye && !(await yuklerAcikMi())) redirect("/profil");
  const ilanDb = uye ? anaPrisma : prisma;
  const uyeDurum = uye ? await uyeIlanDurumlari() : new Map<number, string>();
  // Engellenen numaralar (üyenin kendi + herkes için kara liste) listeye hiç gelmez
  const engelliNumaralar = uye
    ? await Promise.all([kisiselEngelliler(), yanlisNumaralar()]).then(([a, b]) => new Set([...a, ...b]))
    : new Set<string>();
  const uyeTakipIdleri = [...uyeDurum].filter(([, d]) => d !== "ELENDI").map(([id]) => id);
  const uyeGizliIdler = [...uyeDurum].filter(([, d]) => d === "ELENDI").map(([id]) => id);
  const sekmeKodlari = uye ? UYE_SEKMELERI : SEKMELER.map((s) => s.kod);
  const sekme = sekmeKodlari.includes(sp.sekme as string)
    ? (sp.sekme as string)
    : "YENI";
  const odakId = Number(sp.id);
  const odak =
    Number.isInteger(odakId) && odakId > 0 ? odakId : null;
  const arsivGoster = sp.arsiv === "1";

  const neredenHam = (sp.nereden || "").trim();
  const nereyeHam = (sp.nereye || "").trim();
  const cikisIl = neredenHam ? ilBul(neredenHam) : null;
  const varisIl = nereyeHam ? ilBul(nereyeHam) : null;
  const neredenHata = Boolean(neredenHam && !cikisIl);
  const nereyeHata = Boolean(nereyeHam && !varisIl);

  const tercih = await aiTercihleriOku();
  const koridorIllerListe = koridorIlKumesi(tercih.koridorIller);
  const koridorSikiKosul: Prisma.YukIlaniWhereInput =
    koridorIllerListe.length > 0
      ? {
          cikisIl: { in: [...koridorIllerListe, ...tercih.seferCikisIller] },
          varisIl: { in: koridorIllerListe },
        }
      : { cikisIl: { not: null }, varisIl: { not: null } };

  // Arşiv canlandırma cron'da (ai-kuyruk) — sayfa açılışında DB yazısı paneli kilitliyordu.

  const rotaFiltresiVar = Boolean(neredenHam || nereyeHam);
  const aktifDurumlar = [
    "YENI",
    "ILGILENIYOR",
    "ILETISIME_GECILDI",
    "PAZARLIKTA",
    "CEVAP_YOK",
    "ALINDI",
  ] as const;

  // Şehir/rota aranınca «Yeni» sekmesi Ankara çıkışını yutuyordu:
  // Bilgi Sor / Ara sonrası durum ILETISIME_GECILDI oluyor, Yeni'de 0 kalıyordu.
  let tabanFiltre: Prisma.YukIlaniWhereInput =
    sekme === "SUPHELI"
      ? {
          OR: [
            { guvenSkoru: { lt: SUPHE_SINIRI }, durum: { not: "ARSIV" } },
            { durum: "ELENDI" },
          ],
        }
      : sekme === "HEPSI"
        ? {
            guvenSkoru: { gte: LISTE_GUVEN },
            durum: { notIn: ["ARSIV", "ELENDI"] },
            ...koridorSikiKosul,
          }
        : sekme === "DONUS"
          ? {
              guvenSkoru: { gte: LISTE_GUVEN },
              donusTalebiId: { not: null },
              ...koridorSikiKosul,
            }
          : sekme === "YENI"
            ? { durum: "YENI", ...tercihKosulu(tercih, { webDahil: true }) }
            : sekme === "ILGILENIYOR"
              ? {
                  durum: {
                    in: [
                      "ILGILENIYOR",
                      "ILETISIME_GECILDI",
                      "PAZARLIKTA",
                      "CEVAP_YOK",
                      "ALINDI",
                    ],
                  },
                }
              : { durum: sekme, guvenSkoru: { gte: LISTE_GUVEN } };

  if (rotaFiltresiVar && (sekme === "YENI" || sekme === "ILGILENIYOR")) {
    // Elle şehir/rota aranınca web sitesi (yuklegel) ilanları da sonuca girer
    tabanFiltre = {
      durum: { in: [...aktifDurumlar] },
      ...tercihKosulu(tercih, { webDahil: true }),
    };
  }

  if (uye) {
    // Yöneticinin ilan durumu (ilgileniyor, aldı…) üyenin listesini etkilemez
    tabanFiltre =
      sekme === "ILGILENIYOR"
        ? { id: { in: uyeTakipIdleri } }
        : sekme === "HEPSI"
          ? {
              guvenSkoru: { gte: LISTE_GUVEN },
              id: { notIn: uyeGizliIdler },
              ...koridorSikiKosul,
              ...aracKosulu(tercih),
            }
          : {
              // Yöneticinin Yeni sekmesiyle aynı kural (güven eşiği yok)
              ...tercihKosulu(tercih, { webDahil: true }),
              // Yeni: üyenin henüz dokunmadıkları (rota aramasında takiptekiler de görünür)
              id: { notIn: rotaFiltresiVar ? uyeGizliIdler : [...uyeDurum.keys()] },
            };
  }

  // Tek şehir: çıkış VEYA varış. İkisi dolu: havza (Gebze=Kocaeli → İstanbul
  // aramasına girsin; aksi halde Ankara→İstanbul chip’i sürekli boş kalır).
  let rotaKosul: Prisma.YukIlaniWhereInput = {};
  if (neredenHata || nereyeHata) {
    if (neredenHata) rotaKosul.cikisIl = "__yok__";
    if (nereyeHata) rotaKosul.varisIl = "__yok__";
  } else if (cikisIl && varisIl) {
    rotaKosul = {
      cikisIl: { in: sehirHavzasi(cikisIl) },
      varisIl: { in: sehirHavzasi(varisIl) },
    };
  } else if (cikisIl && !nereyeHam) {
    rotaKosul = { OR: [{ cikisIl }, { varisIl: cikisIl }] };
  } else if (varisIl && !neredenHam) {
    rotaKosul = { OR: [{ varisIl }, { cikisIl: varisIl }] };
  } else if (cikisIl) {
    rotaKosul = { cikisIl };
  } else if (varisIl) {
    rotaKosul = { varisIl };
  }

  // Yeni sekmesi: son 4 saatte paylaşılan (elle rota araması yapıldıysa 6 saat).
  // Takipteki işler (İlgileniyor vb.) 6 saat kalır.
  const tazeSinir =
    sekme === "YENI" && !arsivGoster && !rotaFiltresiVar ? yeniIlanSinir() : panelTazeSinir();
  const tazelikKosul: Prisma.YukIlaniWhereInput = arsivGoster
    ? {
        // Arşiv filtresi açık: ARSIV dahil, 60 güne kadar (havuz gibi)
        OR: [
          { durum: "ARSIV" },
          {
            AND: [
              {
                OR: [
                  { createdAt: { gte: tazeSinir } },
                  { sonGorulme: { gte: tazeSinir } },
                ],
              },
              ...(sekme === "SUPHELI"
                ? []
                : [{ durum: { notIn: ["ELENDI"] } }]),
            ],
          },
        ],
      }
    : sekme === "SUPHELI"
      ? {
          OR: [
            { createdAt: { gte: tazeSinir } },
            { sonGorulme: { gte: tazeSinir } },
          ],
          durum: { not: "ARSIV" },
        }
      : {
          AND: [
            { OR: [{ createdAt: { gte: tazeSinir } }, { sonGorulme: { gte: tazeSinir } }] },
            gorunurDurumKosulu(uye),
          ],
        };

  const numaraKosul: Prisma.YukIlaniWhereInput = {
    AND: [{ telefon: { not: null } }, { telefon: { not: "" } }],
  };
  // Araç konumu: varsayılan TÜM bölge (yakın çevre en üstte). Yalnız çevreyi görmek için "çevreye süz" (?yakin=1).
  // 23.11: varsayılan çevre süzgeciyken 99 uygun ilanın yalnız 3'ü görünüyordu ("panelde yük yok").
  const [arac, kayitliYonler, bakilanlar, hatModu] = await Promise.all([aracMerkezi(), aracYonleri(), import("@/lib/bakilanIlan").then((m) => m.bakilanIlanlar()), aracHatModu()]);
  // Açık sefer varsa boşaltma yeri her şeyin önünde (patron 23.12). Sefer yoksa telefonun bulunduğu il
  // yalnız BU EKRANIN sırasını belirler; bildirimler kayıtlı araç konumuna bakar.
  const telefonIl = ilBul((await cookies()).get(TELEFON_KONUM_CEREZI)?.value);
  const seferde = arac.seferId !== null;
  const konum = seferde ? arac.konum : (telefonIl ?? arac.konum);
  const merkez: Merkez | null = seferde ? arac.merkez : konum;
  const yonler = hatModu ? hatYonleri(konum) : kayitliYonler;
  const yonCevreleri = Object.fromEntries(yonler.map((il) => [il, yakinIller(il).slice(1)]));
  // Varsayılan: TÜM koridor ilanları görünür (yakın olanlar en üstte sıralanır).
  // Yalnız kullanıcı bilerek «çevreye süz» (?yakin=1) dediğinde daraltılır; kimse farkında olmadan ilan kaçırmaz.
  const konumFiltresi = Boolean(
    (konum || yonler.length > 0) &&
      sekme === "YENI" &&
      !rotaFiltresiVar &&
      // 11.12 patron: "panele çok az yük geliyor" — İstanbul çevresi süzgeci 401 ilanın 23'ünü gösteriyordu.
      // Varsayılan tüm liste (yakın çevre en üstte); yalnız «çevreye süz» (?yakin=1) daraltır.
      sp.yakin === "1"
  );
  const filtre: Prisma.YukIlaniWhereInput = {
    AND: [
      tabanFiltre,
      rotaKosul,
      tazelikKosul,
      numaraKosul,
      konumFiltresi ? konumKosulu(merkez, yonler, ADAY_IL_KM) : {},
    ],
  };
  const tekSehirArama = Boolean(
    (cikisIl && !nereyeHam && !neredenHata) ||
      (varisIl && !neredenHam && !nereyeHata)
  );
  const tekSehirAd = cikisIl || varisIl;

  const sayacTazelik: Prisma.YukIlaniWhereInput = {
    AND: [
      { OR: [{ createdAt: { gte: tazeSinir } }, { sonGorulme: { gte: tazeSinir } }] },
      gorunurDurumKosulu(uye),
      { telefon: { not: null } },
      { telefon: { not: "" } },
    ],
  };

  const [ilanlarHam, kaynakSayisi, yeniSayisi, donusSayisi, supheliSayisi, hatMap] =
    await Promise.all([
      ilanDb.yukIlani.findMany({
        where: filtre,
        orderBy: [{ sonGorulme: "desc" }, { createdAt: "desc" }],
        take: 300,
        include: { kaynak: { select: { ad: true, tur: true } } },
      }),
      ilanDb.ilanKaynagi.count({ where: { aktif: true } }),
      ilanDb.yukIlani.count({
        where: {
          AND: [
            uye ? { id: { notIn: [...uyeDurum.keys()] } } : { durum: "YENI" },
            sayacTazelik,
            tercihKosulu(tercih, { webDahil: true }),
            // Liste konuma göre süzülüyorsa sayaç da aynı ilanları saysın
            konumFiltresi ? konumKosulu(merkez, yonler, ADAY_IL_KM) : {},
          ],
        },
      }),
      uye ? Promise.resolve(0) : prisma.yukIlani.count({
        where: {
          AND: [
            { donusTalebiId: { not: null } },
            koridorSikiKosul,
            sayacTazelik,
            webKaynakHaricKosulu(),
          ],
        },
      }),
      uye ? Promise.resolve(0) : prisma.yukIlani.count({
        where: {
          AND: [
            {
              OR: [
                { guvenSkoru: { lt: SUPHE_SINIRI }, durum: { not: "ARSIV" } },
                { durum: "ELENDI" },
              ],
            },
            {
              OR: [
                { createdAt: { gte: tazeSinir } },
                { sonGorulme: { gte: tazeSinir } },
              ],
              durum: { not: "ARSIV" },
            },
            webKaynakHaricKosulu(),
          ],
        },
      }),
      hatOrtalamalariYukle(),
    ]);

  // Bildirimden gelinen ilan (id=) listenin filtresine takılsa da en üstte görünsün
  const odakEk =
    odak && !ilanlarHam.some((i) => i.id === odak)
      ? await ilanDb.yukIlani.findUnique({
          where: { id: odak },
          include: { kaynak: { select: { ad: true, tur: true } } },
        })
      : null;
  // Yakın çevre: aday iller geniş alınır, yükleme noktası ~55 km içinde olanlar kalır (yalnız görüntü)
  const yakinOnce = merkez && sekme === "YENI" && !rotaFiltresiVar && !konumFiltresi;
  // Liste en yeni 300 ilanla sınırlı: yakındaki daha eski ilan (4 saat içinde) sınıra takılıp kaybolmasın
  const yakinEk =
    yakinOnce && ilanlarHam.length >= 300
      ? await ilanDb.yukIlani.findMany({
          where: { AND: [filtre, konumKosulu(merkez), { id: { notIn: ilanlarHam.map((i) => i.id) } }] },
          orderBy: [{ sonGorulme: "desc" }, { createdAt: "desc" }],
          take: 100,
          include: { kaynak: { select: { ad: true, tur: true } } },
        })
      : [];
  const siraliHam = [...ilanlarHam, ...yakinEk];
  const kademeler = yakinOnce ? new Map(siraliHam.map((i) => [i.id, yakinlikKademesi(merkez, i)] as const)) : null;
  const yerAdi = merkez ? merkezAdi(merkez) : "";
  const bolumAdlari = [
    yerAdi === konum ? `${konum} çıkışlı` : `${yerAdi} ve ${konum} çıkışlı`,
    `${yerAdi} çevresi (${merkez ? cevreKm(merkez) : 0} km)`,
    "Diğer iller",
  ] as const;
  // İstanbul karşı yaka (Avrupa) yükleri yönetici ve üye listesinde gösterilmez (kayıtta kaçanlar dahil)
  const ilanlar = (odakEk ? [odakEk, ...siraliHam] : siraliHam)
    .filter((i) => !konumFiltresi || !merkez || i.id === odak || yakinCevredeMi(merkez, i))
    .filter((i) => i.id === odak || yakaKaydaUygunMu(i, tercih.koridorIller));

  const gorusmeMap = new Map<number, string>();
  // Yöneticinin WhatsApp görüşmeleri üyeye gösterilmez
  if (ilanlar.length > 0 && !uye) {
    const gorusmeler = await prisma.whatsAppGorusme.findMany({
      where: { ilanId: { in: ilanlar.map((i) => i.id) } },
      orderBy: { id: "desc" },
      select: {
        ilanId: true,
        durum: true,
        ozet: true,
        cevapMetin: true,
        hata: true,
        hatirlatma: true,
        manuel: true,
        cevapBilgi: true,
      },
    });
    for (const g of gorusmeler) {
      if (!gorusmeMap.has(g.ilanId)) gorusmeMap.set(g.ilanId, gorusmeSatiri(g));
    }
  }

  const aiAcik = aiKullanilabilir();
  // 13.12: kopma/kısıt uyarısı ekranda gösterilmez (yalnız Telegram). Ekranda yalnız eşleme kodu kalır.
  const okuyucuSorunlari = uye
    ? []
    : (await daemonSorunlari().catch(() => [])).filter((s) => s.ad.startsWith("whatsapp") && /eşleme|oturumu kapandı/i.test(s.baslik));
  const killSwitch = aiKapaliMi();
  const anahtarVar = Boolean(process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY);
  const cipler = rotaCipleri(tercih.rotalar);

  let sirali = ilanlar
    .filter((i) => i.id === odak || (i.telefon || "").replace(/\D/g, "").length >= 10)
    .filter((i) => !engelliNumaralar.has(numaraAnahtari(i.telefon)))
    // Uygulama satmak için atılan sahte (yem) listeler — kuyruğa girmeden önce de eleniyor
    .filter((i) => !yemIlanMi(sadelestir(i.hamMetin)))
    // Yurt dışı, varışı belirsiz, küçük kamyonet/Isuzu/on teker/kırkayak ve 1–15 paletlik parça yükler hiçbir listede görünmez
    .filter((i) => {
      if (!i.cikisIl || !i.varisIl) return false;
      const temizHam = i.hamMetin.startsWith(ARAC_ELENDI_ONEK) ? i.hamMetin.slice(ARAC_ELENDI_ONEK.length) : i.hamMetin;
      if (ilanYurtDisiMi(i, temizHam)) return false;
      if (i.id === odak) return true;
      const ilgiliSatir =
        (i.nereden && i.nereye ? rotaSatiriniBul(i.nereden, i.nereye, temizHam) : null) ||
        (temizHam.length < 400 && rotaSatirSayisi(temizHam) <= 1 ? temizHam : null);
      return !kucukAracYukuMu(i, ilgiliSatir) && !parcaYukMu(i, temizHam);
    })
    // Üye: kendi aracına uymayan (frigo, damper, lowbed…) ilan görünmez — kod yetmez, metne de bakılır
    // Yönetici: kayıtta kaçmış damper/frigo/kamyon ilanları da görünmez (elenenler sekmesi hariç)
    .filter((i) => i.id === odak || (!uye && i.durum !== "YENI") || araciUyuyorMu(i, tercih, i.hamMetin))
    .sort((a, b) => {
    // İki şehir: tam rota üstte, sonra aynı çıkış/varış, havza en sonda
    if (cikisIl && varisIl) {
      const puan = (i: (typeof ilanlar)[0]) => {
        if (i.cikisIl === cikisIl && i.varisIl === varisIl) return 3;
        if (i.cikisIl === cikisIl || i.varisIl === varisIl) return 2;
        return 1;
      };
      const d = puan(b) - puan(a);
      if (d !== 0) return d;
    }
    // Nereden dolu → önce o ilden çıkanlar (Ankara aramada Pamukova→Ankara üste binmesin)
    if (cikisIl && !nereyeHam) {
      const aC = a.cikisIl === cikisIl ? 1 : 0;
      const bC = b.cikisIl === cikisIl ? 1 : 0;
      if (aC !== bC) return bC - aC;
    }
    if (varisIl && !neredenHam) {
      const aV = a.varisIl === varisIl ? 1 : 0;
      const bV = b.varisIl === varisIl ? 1 : 0;
      if (aV !== bV) return bV - aV;
    }
    // Önce bulunulan ilden çıkanlar, sonra 55 km çevresi, sonra diğerleri; kendi içinde en yeni üstte
    if (kademeler) {
      const d = (kademeler.get(a.id) ?? 2) - (kademeler.get(b.id) ?? 2);
      if (d !== 0) return d;
    }
    return b.createdAt.getTime() - a.createdAt.getTime();
  });
  if (odak) {
    const idx = sirali.findIndex((i) => i.id === odak);
    if (idx > 0) {
      sirali = [sirali[idx], ...sirali.filter((i) => i.id !== odak)];
    }
  }

  const iyiSayisi = sirali.filter(iyiIsMi).length;
  const cikisHavza =
    cikisIl && varisIl ? sehirHavzasi(cikisIl) : cikisIl ? [cikisIl] : [];
  const varisHavza =
    cikisIl && varisIl ? sehirHavzasi(varisIl) : varisIl ? [varisIl] : [];
  const filtreOzet = tekSehirArama
    ? `${tekSehirAd} (çıkış veya varış · aktif ilanlar)`
    : cikisIl && varisIl
      ? `çıkış ${cikisHavza.join("/")} · varış ${varisHavza.join("/")} · aktif`
      : [
          cikisIl
            ? `çıkış ${cikisIl}${neredenHam !== cikisIl ? ` (${neredenHam})` : ""}`
            : null,
          varisIl
            ? `varış ${varisIl}${nereyeHam !== varisIl ? ` (${nereyeHam})` : ""}`
            : null,
          rotaFiltresiVar ? "aktif ilanlar" : null,
        ]
          .filter(Boolean)
          .join(" · ");

  // Dönüş önerisi listede ekstra 3 sorgu yapıyordu — kart menüsüne bırakıldı.
  const donusMap = new Map<
    number,
    { id: number; rota: string; fiyat: string | null }[]
  >();

  function karIcin(ilan: (typeof sirali)[0]) {
    const key = hatAnahtar(ilan.cikisIl, ilan.varisIl);
    const hat = key ? hatMap.get(key) : null;
    // Anlamsız fiyat (₺13/ton vb.) → kâr gösterme
    if (
      ilan.fiyatBelirsiz ||
      fiyatAkliDisiMi(ilan) ||
      ((!ilan.ucret || ilan.ucret <= 0) &&
        (!ilan.fiyatTon || ilan.fiyatTon <= 0))
    ) {
      const ozet = karHesapla(
        { ...ilan, ucret: null, fiyatTon: null },
        tercih.maliyet,
        hat
      );
      const yazi = karOzetYazi(ozet);
      return {
        mesafe: yazi.mesafe,
        yakit: null,
        hgs: null,
        net: "fiyat okunamadı",
        tlKm: null,
        uyari: null,
        netPozitif: undefined as boolean | undefined,
      };
    }
    const ozet = karHesapla(ilan, tercih.maliyet, hat);
    const yazi = karOzetYazi(ozet);
    if (!yazi.mesafe && !yazi.net) return null;
    // Negatif net → yanlış fiyat okuması; yanıltma
    if (ozet.netTl !== null && ozet.netTl < 0) {
      return {
        ...yazi,
        net: "fiyat okunamadı",
        netPozitif: undefined as boolean | undefined,
        uyari: "Fiyat akıl dışı — kâr hesaplanmadı",
      };
    }
    return {
      ...yazi,
      netPozitif: ozet.netTl === null ? undefined : ozet.netTl >= 0,
    };
  }

  // Dönüş sekmesi: aktif yolculuk (en yenisi) — başlık rotası ve panel
  const yolculuk =
    sekme === "DONUS" ? ((await aktifYolculuklar().catch(() => []))[0] ?? null) : null;

  const aracFiltreYazi =
    [
      tercih.aracTipleri.map((k) => aracTipiAdi(k)).join("/") || null,
      tercih.maxTonaj ? `≤${tercih.maxTonaj}t` : null,
      tercih.minUcret ? `≥${tlYaz(tercih.minUcret)}` : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Filtre yok";

  const bildirimler = uye ? null : (
    <>
      {okuyucuSorunlari.map((s) => {
        const kod = s.ad.startsWith("whatsapp") ? eslemeKodu(s.detay) : null;
        const eslemeSorunu = s.ad.startsWith("whatsapp") && /eşleme|oturumu kapandı/i.test(s.baslik);
        return (
          <div key={s.ad} className="rounded-2xl bg-[#fee2e2] px-4 py-3 text-[13px] text-[#7f1d1d]">
            <strong>{s.baslik}.</strong>{" "}
            {s.ad === "whatsapp" && /QR/.test(s.detay) ? (
              <WaQr />
            ) : kod ? (
              <>
                <span className="mt-2 block select-all font-mono text-[26px] font-bold tracking-[0.2em]">{kod}</span>
                <span className="block">
                  WhatsApp → Bağlı cihazlar → Cihaz bağla → «Bunun yerine telefon numarasıyla bağla» → bu kodu gir.
                </span>
              </>
            ) : (
              <span className="select-all">{s.detay}</span>
            )}
            {eslemeSorunu && (
              <form action={whatsappYeniKodIste} className="mt-2">
                <button type="submit" className="rounded-xl bg-[#7f1d1d] px-3 py-2 text-[13px] font-semibold text-white">
                  Yeni kod al
                </button>
                <span className="ml-2 text-[12px]">20 sn sonra sayfayı yenile</span>
              </form>
            )}
          </div>
        );
      })}
      {killSwitch && (
        <div className="rounded-2xl bg-[#fff1dc] px-4 py-3 text-[13px] text-[#7c2d12]">
          <strong>AI kapalı.</strong> Tarama devam eder; kuyruk birikir.
        </div>
      )}
      {!killSwitch && !anahtarVar && (
        <div className="rounded-2xl bg-[#fee2e2] px-4 py-3 text-[13px] text-[#7f1d1d]">
          <strong>AI anahtarı (Claude / OpenAI) yok.</strong>
        </div>
      )}
      {aiAcik && kaynakSayisi === 0 && (
        <div className="rounded-2xl bg-white px-4 py-3 text-[13px] text-[#3b4262]">
          Telegram botunu gruba ekle veya Ayarlar&apos;dan kaynak ekle.
        </div>
      )}
    </>
  );

  return (
    <YukBulGorunum
      v={{
        sekme,
        nereden: neredenHam,
        nereye: nereyeHam,
        cipler,
        sekmeler: SEKMELER.filter((s) => sekmeKodlari.includes(s.kod) && (s.kod !== "SUPHELI" || sekme === "SUPHELI")).map((s) => ({
          kod: s.kod,
          ad: s.ad,
          href: sekmeHref(s.kod, neredenHam, nereyeHam, arsivGoster),
          rozet: s.kod === "YENI" ? yeniSayisi : s.kod === "DONUS" ? donusSayisi : s.kod === "SUPHELI" ? supheliSayisi : null,
        })),
        konum,
        telefonIl,
        seferYeri: seferde ? yerAdi : null,
        bolumAdlari: kademeler ? [...bolumAdlari] : undefined,
        yonler,
        yonCevreleri,
        hatModu,
        konumFiltresi,
        konumLink: konumFiltresi ? "/ai/yukler?her=1" : "/ai/yukler?yakin=1",
        aracFiltreYazi,
        seciliDorseler: tercih.aracTipleri,
        yonSeciciGoster: sekme === "YENI" && !rotaFiltresiVar,
        durumSatiri:
          iyiSayisi > 0
            ? `${iyiSayisi} taze iyi iş`
            : yeniSayisi > 0
              ? `${yeniSayisi} yeni ilan`
              : kaynakSayisi > 0
                ? "Şu an yeni ilan yok"
                : uye
                  ? "Şu an yeni ilan yok"
                  : "Kaynak yok — Ayarlar’dan aç",
        bildirimler,
        ilanlar: sirali.map((ilan) => ({
          id: ilan.id,
          durum: uye ? (uyeDurum.get(ilan.id) ?? "YENI") : ilan.durum,
          nereden: ilan.nereden,
          nereye: ilan.nereye,
          cikisIl: ilan.cikisIl,
          varisIl: ilan.varisIl,
          tonaj: ilan.tonaj,
          yukTipi: ilan.yukTipi,
          aracTipi: ilan.aracTipi,
          aracTipiKod: ilan.aracTipiKod,
          aracUzunluk: ilan.aracUzunluk,
          koridorTipi: ilan.koridorTipi,
          ucret: ilan.ucret,
          fiyatTon: ilan.fiyatTon,
          fiyatBelirsiz: ilan.fiyatBelirsiz,
          firmaAdi: ilan.firmaAdi,
          telefon: ilan.telefon,
          waNot: gorusmeMap.get(ilan.id) ?? null,
          // Telegram kimliği yöneticinin hesabıyla mesaj için: üyede yok
          gonderenUserId: uye ? null : ilan.gonderenUserId,
          uye,
          yakinlik: merkez ? yakinlikYazisi(merkez, yuklemeYakinligi(merkez, ilan)) : null,
          guvenSkoru: ilan.guvenSkoru,
          hamMetin: ilan.hamMetin.startsWith(ARAC_ELENDI_ONEK) ? ilan.hamMetin.slice(ARAC_ELENDI_ONEK.length) : ilan.hamMetin,
          createdAt: ilan.createdAt,
          sonGorulme: ilan.sonGorulme,
          donusTalebiId: ilan.donusTalebiId,
          kaynakAd: ilan.kaynak?.ad ?? null,
          paylasYolu: ilanPaylasYolu(ilan.id),
          ucretYazi: ilan.ucret !== null ? kurustanGiris(ilan.ucret) : null,
          odakli: odak === ilan.id,
          bolum: kademeler && ilan.id !== odak ? bolumAdlari[kademeler.get(ilan.id) ?? 2] : undefined,
          bakildi: bakilanlar.has(ilan.id),
          soluk: solukMu(ilan.sonGorulme),
          vurgulu: iyiIsMi(ilan),
          kar: karIcin(ilan),
          donusOnerileri: donusMap.get(ilan.id),
        })),
        supheli: { sayi: supheliSayisi, href: sekmeHref("SUPHELI", neredenHam, nereyeHam, arsivGoster) },
        bosMesaj:
          neredenHam || nereyeHam
            ? tekSehirArama
              ? `${tekSehirAd} çıkışlı / varışlı ilan yok.`
              : "Bu rotada ilan yok."
            : sekme === "YENI"
              ? "Şu an yeni ilan yok."
              : sekme === "ILGILENIYOR"
                ? "Takipte ilan yok. Kalbe basarak takibe alabilirsin."
                : "Bu listede kayıt yok.",
        filtreKaldirHref: neredenHam || nereyeHam ? `/ai/yukler?sekme=${encodeURIComponent(sekme)}` : null,
        filtreOzet: filtreOzet && !neredenHata && !nereyeHata ? filtreOzet : null,
        yerHatasi:
          neredenHata || nereyeHata
            ? `Yer adı çözülemedi${neredenHata ? `: «${neredenHam}»` : ""}${nereyeHata ? `${neredenHata ? "," : ":"} «${nereyeHam}»` : ""}. İl veya ilçe yaz (Ostim, Gebze, Hadımköy…).`
            : null,
        arsiv: { goster: arsivGoster, href: sekmeHref(sekme, neredenHam, nereyeHam, !arsivGoster) },
        uye,
        yolculuk: yolculuk
          ? { id: yolculuk.id, cikis: yolculuk.cikis, varis: yolculuk.varis, cikisIl: yolculuk.cikisIl, cevre: yakinIller(yolculuk.cikisIl).slice(1) }
          : null,
      }}
    />
  );
}
