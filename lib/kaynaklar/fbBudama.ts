/**
 * Facebook grupları için akıllı verim ölçümü ve otomatik grup çıkış (budama) kuralları.
 *
 * Kritik İlkeler:
 * 1) Dedup Öncesi Kalkan (koridorAdayGonderi): Aynı ilan 5 dk önce WhatsApp'tan yakalanmış olsa bile
 *    Facebook grubunda paylaşıldığı görülürse o grup "koridor yükü üretiyor" sayılır ve ASLA çıkılmaz!
 * 2) Milat Koruması (fb_verim_milat): Eski kod hataları dönemindeki 0 ilan geçmişi grupların aleyhine sayılmaz;
 *    ancak geçmişte üretilmiş ilanlar grubun lehine (altın kalkan) sayılır.
 * 3) İki Katmanlı Eleme:
 *    - Katman 1 (Hızlı): Adı açıkça yabancı / evden eve / oto pazar / sadece kamyonet / sadece boş araç / koridor dışı il olanlar
 *      veya >=2 taramada >=12 gönderinin >=%65'i çöp/yurt dışı/kamyonet olup 0 koridor adayı çıkaranlar.
 *    - Katman 2 (Kanıtlı): Milattan sonra en az 5 farklı günde ve >=8-10 taramada 0 koridor adayı çıkaranlar veya tamamen ölü gruplar.
 */
import { prisma } from "@/lib/prisma";
import { aiTercihleriOku } from "@/lib/ayarlar";
import { illeriBul, sadelestir } from "@/lib/iller";
import { koridorIlKumesi } from "@/lib/koridor";
import { FACEBOOK_GRUP, FACEBOOK_ORTAK_HEDEF } from "@/lib/kaynaklar/facebook";
import { bosAracYukAriyorMu, telefonVarMi, yuklemeIfadesiVarMi } from "@/lib/kaynaklar/onFiltre";
import { SESSIZ_ANAHTAR, type SessizKaynak } from "@/lib/kaynaklar/verimsizKaynak";
import { alakasizGrupAdiMi } from "@/lib/kaynaklar/whatsapp";

export const FB_VERIM_MILAT_ANAHTAR = "fb_verim_milat";
export const FB_GRUP_VERIM_ANAHTAR = "fb_grup_verim";
const ISTISNA_ANAHTAR = "ai_sessiz_istisna";

const GUN_MS = 24 * 60 * 60 * 1000;

export type FbGrupVerim = {
  ilkTaramaMs: number;
  sonTaramaMs: number;
  taramaSayisi: number;
  farkliGunler: string[];
  okunanGonderi: number;
  tazeGonderi: number;
  koridorAdayGonderi: number;
  copGonderi: number;
  hasatDavet: number;
  bulunamadiSayac?: number;
};

export type FbCikisAdayi = {
  id: number;
  hedef: string;
  ad: string;
  hasatKaynak: string | null;
  uyeMi: boolean;
  sebep: string;
};

const AD_YABANCI =
  /\b(iran|irak|suriye|surye|rusya|ukrayna|moskova|azer|azerbaycan|uzbekiston|ozbekistan|kazakistan|gurcistan|turkmenistan|bulgaristan|romanya|almanya|orta dogu|uluslararasi|yurt ?disi|yurtdisi|international|export|import|bazargan)\b/;
const DIS_BOLGE = /\b(guneydogu|dogu bolgesi|dogu anadolu|dogu karadeniz|trakya)\b/;
const ARAP_KIRIL_HARF = /[\u0400-\u04FF\u0600-\u06FF]/;

const YURT_DISI_METIN =
  /\b(romanya|gurcistan|bulgaristan|azerbaycan|baku|tiflis|poti|batum|rusya|moskova|iran|irak|erbil|suriye|yunanistan|almanya|ukrayna|kazakistan|ozbekistan|turkmenistan|kirgizistan|tacikistan|afganistan|yurt ?disi|uluslararasi)\b/;
const HAFIF_ARAC_METIN =
  /\b(kamyonet|panelvan|panel van|doblo|minivan|pikap|pickup|hafif ticari|kangoo|caddy|fiorino|evden eve|ev tasima|oto kurtarma|satilik cekici|satilik dorse|satilik tir)\b/;
const AGIR_VASITA_METIN = /\b(tir|tirlar|13 ?60|1360|dorse|tenteli|frigo|lowbed|damper|kirkayak|kamyon)\b/;

function trGun(): string {
  return new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
}

function yabanciBayrakVar(metin: string): boolean {
  return (metin.match(/[\u{1F1E6}-\u{1F1FF}]{2}/gu) ?? []).some((b) => b !== "🇹🇷");
}

/** Grup adı açıkça alakasız, yabancı, sadece boş araç veya tamamen koridor dışı illere mi ait? */
export function fbGrupAdiKesinCikisSebebi(ad: string, koridor: Set<string>): string | null {
  const ham = (ad || "").trim();
  if (!ham) return null;
  if (ARAP_KIRIL_HARF.test(ham)) return "Yabancı alfabe (Arapça/Kiril)";
  const sade = sadelestir(ham);
  if (AD_YABANCI.test(sade)) return "Yurt dışı nakliye grubu";
  if (alakasizGrupAdiMi(ham)) return "Alakasız grup (kamyonet / evden eve / oto pazar)";
  if (/bo[şs]\s*ara[çc]/i.test(ham) && !/y[üu]k/i.test(ham)) return "Sadece boş araç şoför grubu";
  if (DIS_BOLGE.test(sade)) return "Koridor dışı bölge grubu";
  const iller = [...new Set(illeriBul(ham, { sadeceIlAdi: true }))];
  if (iller.length > 0 && !iller.some((il) => koridor.has(il))) {
    return `Koridor dışı il grubu (${iller.join(", ")})`;
  }
  return null;
}

/** Dedup öncesi gönderide gerçek koridor tır yükü sinyali var mı? */
export function fbKoridorYukSinyaliMi(metin: string, koridor: Set<string>): boolean {
  if (!metin || !telefonVarMi(metin)) return false;
  if (bosAracYukAriyorMu(metin)) return false;
  const sade = sadelestir(metin);
  if (HAFIF_ARAC_METIN.test(sade) && !AGIR_VASITA_METIN.test(sade)) return false;
  if (YURT_DISI_METIN.test(sade) || yabanciBayrakVar(metin)) return false;

  const tumIller = [...new Set(illeriBul(metin))];
  if (tumIller.length === 0) return false;
  const koridorSayisi = tumIller.filter((il) => koridor.has(il)).length;
  if (koridorSayisi >= 2) return true;
  if (tumIller.length === 1 && koridorSayisi === 1 && yuklemeIfadesiVarMi(metin)) return true; // açık varışlı yükleme (CIKIS)
  return false;
}

/** Gönderi yurt dışı, sadece kamyonet/evden eve veya araç satışı çöpü mü? */
export function fbCopGonderiMi(metin: string): boolean {
  const sade = sadelestir(metin);
  if (YURT_DISI_METIN.test(sade) || yabanciBayrakVar(metin) || ARAP_KIRIL_HARF.test(metin)) return true;
  if (HAFIF_ARAC_METIN.test(sade) && !AGIR_VASITA_METIN.test(sade)) return true;
  if (bosAracYukAriyorMu(metin)) return true;
  return false;
}

/**
 * Verim miladını garanti eder; ilk kurulumda eski hatalar döneminden kalan Facebook
 * susturmalarını (ai_sessiz_kaynaklar) temizler ki tüm gruplar adil biçimde yeniden ölçülsün.
 */
export async function fbVerimMiladiGaranti(): Promise<number> {
  const k = await prisma.ayar.findUnique({ where: { anahtar: FB_VERIM_MILAT_ANAHTAR } });
  const mevcut = Number(k?.deger || 0);
  if (Number.isFinite(mevcut) && mevcut > 1_700_000_000_000) return mevcut;

  const simdi = Date.now();
  await prisma.ayar.upsert({
    where: { anahtar: FB_VERIM_MILAT_ANAHTAR },
    create: { anahtar: FB_VERIM_MILAT_ANAHTAR, deger: String(simdi) },
    update: { deger: String(simdi) },
  });

  // Eski "15d" hatası döneminde susturulmuş Facebook gruplarını bir kez serbest bırak
  try {
    const fbIdler = new Set(
      (await prisma.ilanKaynagi.findMany({ where: { tur: FACEBOOK_GRUP }, select: { id: true } })).map((x) => x.id)
    );
    const sessizKayit = await prisma.ayar.findUnique({ where: { anahtar: SESSIZ_ANAHTAR } });
    if (sessizKayit?.deger) {
      const liste = JSON.parse(sessizKayit.deger) as SessizKaynak[];
      const temiz = liste.filter((s) => !(fbIdler.has(s.id) && s.sebep.startsWith("7 günde")));
      if (temiz.length !== liste.length) {
        await prisma.ayar.update({
          where: { anahtar: SESSIZ_ANAHTAR },
          data: { deger: JSON.stringify(temiz) },
        });
      }
    }
  } catch {
    /* yoksay */
  }

  return simdi;
}

export async function fbGrupVerimHaritasiOku(): Promise<Record<string, FbGrupVerim>> {
  const k = await prisma.ayar.findUnique({ where: { anahtar: FB_GRUP_VERIM_ANAHTAR } });
  if (!k?.deger) return {};
  try {
    return JSON.parse(k.deger) as Record<string, FbGrupVerim>;
  } catch {
    return {};
  }
}

export async function fbGrupVerimHaritasiYaz(harita: Record<string, FbGrupVerim>): Promise<void> {
  const deger = JSON.stringify(harita);
  await prisma.ayar.upsert({
    where: { anahtar: FB_GRUP_VERIM_ANAHTAR },
    create: { anahtar: FB_GRUP_VERIM_ANAHTAR, deger },
    update: { deger },
  });
}

export function fbGrupVerimGuncelleBellek(
  harita: Record<string, FbGrupVerim>,
  kaynakId: number,
  gonderiMetinleri: { metin: string; bayatMi?: boolean }[],
  koridor: Set<string>,
  yeniDavetAdet = 0
): void {
  const simdi = Date.now();
  const bugun = trGun();
  const key = String(kaynakId);
  const eski = harita[key] ?? {
    ilkTaramaMs: simdi,
    sonTaramaMs: simdi,
    taramaSayisi: 0,
    farkliGunler: [],
    okunanGonderi: 0,
    tazeGonderi: 0,
    koridorAdayGonderi: 0,
    copGonderi: 0,
    hasatDavet: 0,
  };

  eski.sonTaramaMs = simdi;
  eski.taramaSayisi += 1;
  if (!eski.farkliGunler.includes(bugun)) {
    eski.farkliGunler = [...eski.farkliGunler, bugun].slice(-15);
  }
  eski.okunanGonderi += gonderiMetinleri.length;
  eski.hasatDavet += yeniDavetAdet;

  for (const g of gonderiMetinleri) {
    if (!g.bayatMi) eski.tazeGonderi += 1;
    if (fbKoridorYukSinyaliMi(g.metin, koridor)) {
      eski.koridorAdayGonderi += 1;
    } else if (fbCopGonderiMi(g.metin)) {
      eski.copGonderi += 1;
    }
  }

  harita[key] = eski;
}

/** Çıkılması veya pasife alınması gereken verimsiz/alakasız Facebook gruplarını döndürür. */
export async function fbCikisAdaylari(): Promise<FbCikisAdayi[]> {
  const milatMs = await fbVerimMiladiGaranti();
  const tercih = await aiTercihleriOku();
  const koridor = new Set(koridorIlKumesi(tercih.koridorIller));
  const verimHarita = await fbGrupVerimHaritasiOku();

  const istKayit = await prisma.ayar.findUnique({ where: { anahtar: ISTISNA_ANAHTAR } });
  let istisnalar = new Set<number>();
  try {
    istisnalar = new Set(JSON.parse(istKayit?.deger || "[]") as number[]);
  } catch {
    istisnalar = new Set();
  }

  const gruplar = await prisma.ilanKaynagi.findMany({
    where: {
      tur: FACEBOOK_GRUP,
      durum: { in: ["AKTIF", "ADAY"] },
      NOT: [{ hedef: { startsWith: "n8n:" } }, { hedef: FACEBOOK_ORTAK_HEDEF }],
    },
    select: {
      id: true,
      hedef: true,
      ad: true,
      durum: true,
      aktif: true,
      hasatKaynak: true,
      bulunanAdet: true,
    },
  });

  if (gruplar.length === 0) return [];

  const ikiHaftaOnce = new Date(Date.now() - 14 * GUN_MS);
  const uretkenHam = await prisma.hamMesaj.groupBy({
    by: ["kaynakId"],
    where: {
      kaynakId: { in: gruplar.map((g) => g.id) },
      createdAt: { gte: ikiHaftaOnce },
      islendi: true,
      OR: [
        { hata: null },
        { hata: { startsWith: "Kayıt adayıydı" } },
        { hata: { startsWith: "ROTA_DEDUP" } },
        { hata: { contains: "ELENDI kaydı" } },
      ],
    },
    _count: { _all: true },
  });
  const uretkenMap = new Map(
    uretkenHam.filter((u) => u.kaynakId != null).map((u) => [u.kaynakId!, u._count._all])
  );

  const simdi = Date.now();
  const milatHazir = simdi - milatMs >= 5 * GUN_MS;
  const adaylar: FbCikisAdayi[] = [];

  for (const g of gruplar) {
    if (istisnalar.has(g.id)) continue;
    const uyeMi = g.hasatKaynak === "FB üye" || g.hasatKaynak === "FB otomatik katılım";
    const istat = verimHarita[String(g.id)];
    const uretkenSayi = uretkenMap.get(g.id) ?? 0;

    // Katman 1A: Grup adından kesin alakasız / yurt dışı / sadece kamyonet / koridor dışı il
    // (Eskiden koridordayken ilan yazmış Sivas/Çanakkale yerel grupları da altın kalkana takılmadan çıkılabilsin!)
    const adSebep = fbGrupAdiKesinCikisSebebi(g.ad, koridor);
    if (adSebep) {
      adaylar.push({ id: g.id, hedef: g.hedef, ad: g.ad, hasatKaynak: g.hasatKaynak, uyeMi, sebep: adSebep });
      continue;
    }

    // Altın Kalkanlar: Gerçek koridor yükü veya grup daveti üreten hiçbir gruptan ASLA çıkılmaz!
    const altinKalkan =
      g.bulunanAdet >= 1 ||
      uretkenSayi >= 1 ||
      (istat?.koridorAdayGonderi ?? 0) >= 2 ||
      (istat?.hasatDavet ?? 0) >= 2;
    if (altinKalkan) continue;

    if (!istat || g.durum !== "AKTIF") continue;

    // Katman 1B: İçerikten hızlı çıkış (>=2 tarama, >=12 gönderi, >=%65 çöp/yurt dışı/kamyonet, 0 koridor yükü)
    if (
      istat.taramaSayisi >= 2 &&
      istat.okunanGonderi >= 12 &&
      istat.koridorAdayGonderi === 0 &&
      istat.copGonderi / istat.okunanGonderi >= 0.65
    ) {
      const oran = Math.round((istat.copGonderi / istat.okunanGonderi) * 100);
      adaylar.push({
        id: g.id,
        hedef: g.hedef,
        ad: g.ad,
        hasatKaynak: g.hasatKaynak,
        uyeMi,
        sebep: `İçeriğin %${oran}'i yurt dışı/kamyonet/alakasız (${istat.okunanGonderi} gönderi, 0 koridor yükü)`,
      });
      continue;
    }

    // Katman 2: Veri toplandıktan sonra çıkış (milat + >=5 farklı gün zorunlu)
    if (!milatHazir) continue;
    if (simdi - istat.ilkTaramaMs < 5 * GUN_MS || istat.farkliGunler.length < 5) continue;

    if (istat.taramaSayisi >= 8 && istat.okunanGonderi >= 20 && istat.koridorAdayGonderi === 0) {
      adaylar.push({
        id: g.id,
        hedef: g.hedef,
        ad: g.ad,
        hasatKaynak: g.hasatKaynak,
        uyeMi,
        sebep: `${istat.farkliGunler.length} günde ${istat.taramaSayisi} tarama (${istat.okunanGonderi} gönderi), 0 koridor yükü`,
      });
      continue;
    }

    if (
      istat.farkliGunler.length >= 7 &&
      istat.taramaSayisi >= 12 &&
      istat.okunanGonderi >= 60 &&
      istat.koridorAdayGonderi <= 1
    ) {
      adaylar.push({
        id: g.id,
        hedef: g.hedef,
        ad: g.ad,
        hasatKaynak: g.hasatKaynak,
        uyeMi,
        sebep: `Çok düşük verim (${istat.okunanGonderi} gönderide ${istat.koridorAdayGonderi} aday)`,
      });
      continue;
    }

    if (
      istat.farkliGunler.length >= 6 &&
      istat.taramaSayisi >= 10 &&
      (istat.okunanGonderi < 3 || istat.tazeGonderi < 2)
    ) {
      adaylar.push({
        id: g.id,
        hedef: g.hedef,
        ad: g.ad,
        hasatKaynak: g.hasatKaynak,
        uyeMi,
        sebep: `Ölü grup (${istat.taramaSayisi} taramada yeni gönderi yok)`,
      });
    }
  }

  return adaylar;
}
