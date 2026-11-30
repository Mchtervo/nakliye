/**
 * AI'den önce: rota satırlarının HEPSİ koridor dışına gidiyorsa mesajı AI'ye
 * gönderme. Satır = tam 2 il (çıkış + varış) ve biri koridor dışı; sunucu bu
 * rotaları AI'den sonra zaten atıyordu (BOLGE_ROTA), parası boşa gidiyordu.
 *
 * Ölçüm (31.10, son 2 gün, 1.573 mesaj): 327 mesaj (%21) AI'siz kapanır,
 * bu mesajlardan kaydedilmiş ilan kaybı 0. Çok illi satırlar ("Kartal–Antep
 * Bilecik–Sultanbeyli") ve rota satırı olmayan düz metin dokunulmadan kalır.
 */
import { prisma } from "@/lib/prisma";
import { aiTercihleriOku } from "@/lib/ayarlar";
import { illeriBul } from "@/lib/iller";
import { koridorIlKumesi } from "@/lib/koridor";
import { rotaSatiriMi, satirlaraBol, telefonVarMi } from "@/lib/kaynaklar/onFiltre";
import { satirYonuSec } from "@/lib/kaynaklar/onDedup";

export function hepsiKoridorDisiMi(metin: string, koridor: Set<string>): boolean {
  if (koridor.size === 0 || koridor.size >= 70) return false;
  const satirlar = satirlaraBol(metin);
  const rotalar = satirlar.filter(rotaSatiriMi);
  if (rotalar.length === 0) return false;
  // Rota sayılmayan kısa satırlarda koridor ili geçiyorsa ("ANKARA YÜKLEMELİ:\nBURSA\nERZURUM-AĞRI") mesajı kapatma!
  const digerSatirdaKoridorVar = satirlar
    .filter((s) => !rotaSatiriMi(s))
    .some((s) => illeriBul(s).some((il) => koridor.has(il)));
  if (digerSatirdaKoridorVar && rotalar.length < satirlar.length - 1) {
    // Yalnız en az bir rota satırı koridor dışına gidiyor ama tek-il varış satırları da olabilir:
    const tekIlVarisSatiri = satirlar.some((s) => !rotaSatiriMi(s) && illeriBul(s).length === 1 && koridor.has(illeriBul(s)[0]!));
    if (tekIlVarisSatiri && satirlar.length >= 3) return false;
  }
  return rotalar.every((s) => {
    const iller = [...new Set(illeriBul(s))];
    if (iller.length !== 2) return false;
    // Hem çıkışı hem varışı koridor dışıysa veya varışı koridor dışına gidiyorsa (VARIS/TAM değilse) kapat.
    // Dönüş sekmesi (VARIS) için varışı koridorda olan ("Erzurum → Ankara") rotalar elenmez!
    const yon = satirYonuSec(s, iller[0], iller[1]);
    return !koridor.has(yon.varisIl);
  });
}

/** Bekleyen kuyrukta koridor dışı mesajları AI'siz kapatır; kapatılan adedi döner. */
export async function koridorDisiMesajlariKapat(): Promise<number> {
  const koridor = new Set(koridorIlKumesi((await aiTercihleriOku()).koridorIller));
  const bekleyen = await prisma.hamMesaj.findMany({
    where: { islendi: false },
    select: { id: true, metin: true },
    take: 500,
  });
  const idler = bekleyen.filter((m) => hepsiKoridorDisiMi(m.metin, koridor)).map((m) => m.id);
  if (idler.length === 0) return 0;
  const r = await prisma.hamMesaj.updateMany({
    where: { id: { in: idler }, islendi: false },
    data: { islendi: true, hata: "KORIDOR_DISI_ROTA" },
  });
  return r.count;
}

const JEV_SORULAN_ANAHTAR = "jev_koridor_sorulan";

/**
 * Jev'e "iki ucu koridorda yük var mı?" diye sor; skoru eşiğin altındakini
 * AI'siz kapat. Her mesaj bir kez sorulur (id'ler Ayar'da tutulur).
 */
export async function jevKoridorEle(): Promise<{ soru: number; elenen: number }> {
  const { jevKoridorSkoru, JEV_KORIDOR_ESIK, jevKullanilabilir } = await import("@/lib/ai/jev");
  if (!jevKullanilabilir()) return { soru: 0, elenen: 0 };
  const { YENI_ILAN_MS } = await import("@/lib/ilanTazelik");
  const sinir = new Date(Date.now() - YENI_ILAN_MS);
  const iller = koridorIlKumesi((await aiTercihleriOku()).koridorIller);
  if (iller.length === 0 || iller.length >= 70) return { soru: 0, elenen: 0 };

  const kayit = await prisma.ayar.findUnique({ where: { anahtar: JEV_SORULAN_ANAHTAR } });
  let sorulan: number[] = [];
  try {
    sorulan = JSON.parse(kayit?.deger || "[]") as number[];
  } catch {
    sorulan = [];
  }
  const sorulanSet = new Set(sorulan);
  const koridorSet = new Set(iller);
  const bekleyen = (
    await prisma.hamMesaj.findMany({
      where: { islendi: false, OR: [{ mesajZamani: { gte: sinir } }, { mesajZamani: null, createdAt: { gte: sinir } }] },
      select: { id: true, metin: true },
      orderBy: { createdAt: "desc" },
      take: 120,
    })
  ).filter((m) => {
    if (sorulanSet.has(m.id)) return false;
    // Jev modeli yalnız 43 il adını görür; ilçe/OSB tablosu ("Gebze → İnegöl") koridor ili bulduysa Jev'e eleme yaptırma!
    if (telefonVarMi(m.metin) && illeriBul(m.metin).some((il) => koridorSet.has(il))) return false;
    return true;
  });
  if (bekleyen.length === 0) return { soru: 0, elenen: 0 };

  const elenecek: { id: number; skor: number }[] = [];
  for (let i = 0; i < bekleyen.length; i += 8) {
    const parti = bekleyen.slice(i, i + 8);
    const skorlar = await Promise.all(parti.map((m) => jevKoridorSkoru(m.metin, iller)));
    parti.forEach((m, j) => {
      const s = skorlar[j];
      if (s !== null && s !== undefined) {
        sorulanSet.add(m.id);
        if (s < JEV_KORIDOR_ESIK) elenecek.push({ id: m.id, skor: s });
      }
    });
  }
  for (const e of elenecek) {
    await prisma.hamMesaj.updateMany({
      where: { id: e.id, islendi: false },
      data: { islendi: true, hata: `JEV_KORIDOR: skor ${e.skor.toFixed(2)} < ${JEV_KORIDOR_ESIK} — AI atlandı` },
    });
  }
  const deger = JSON.stringify([...sorulanSet].slice(-2000));
  await prisma.ayar.upsert({
    where: { anahtar: JEV_SORULAN_ANAHTAR },
    create: { anahtar: JEV_SORULAN_ANAHTAR, deger },
    update: { deger },
  });
  return { soru: bekleyen.length, elenen: elenecek.length };
}

/**
 * Bütçe dolu / AI kapalı gibi sert durdurmada kuyruk, deneme sayısını
 * artırıp hata yazmadan çıkıyordu; o mesajlar hakkını yakıp bir daha hiç
 * denenmiyordu (31.10: kesintide gelen 16 mesaj takıldı). Bekleyen, hatasız
 * ama denemesi dolmuş mesajların hakkını iade et.
 */
export async function yanikDenemeleriIadeEt(): Promise<number> {
  const r = await prisma.hamMesaj.updateMany({
    where: { islendi: false, hata: null, denemeSayisi: { gt: 0 } },
    data: { denemeSayisi: 0 },
  });
  return r.count;
}
