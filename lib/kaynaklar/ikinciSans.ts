/**
 * İkinci şans ajanı (08.12.2026 patron: "yük sayısı çok az, hızlandır").
 *
 * Gece denetimi her gün aynı şeyi gösteriyor: ücretsiz modelin "ilan yok / güven düşük /
 * rota yok" deyip attığı mesajların ~%10-25'inde aslında koridor tır yükü var.
 * Bu ajan son 3 saatte böyle atılmış, içinde telefon + en az 2 koridor ili geçen mesajları
 * bir kez daha, tek tek ve güçlü modelle (Haiku) okutur. Her mesaj yalnız bir kez denenir
 * (denemeSayisi 1 → 2), kayıt yine aynı kalite kapısından geçer.
 */
import { prisma } from "@/lib/prisma";
import { aiTercihleriOku } from "@/lib/ayarlar";
import { illeriBul } from "@/lib/iller";
import { koridorIlKumesi } from "@/lib/koridor";
import { MODEL_HIZLI } from "@/lib/ai/modeller";
import { kuyrugunuCoz } from "@/lib/kaynaklar/telegramUye";

const SEBEPLER = ["AI boş ilan listesi", "AI güven <", "AI rota yok", "AI ilan yok", "AI satır elemesi"];
const TELEFON = /(?:\+?90|0)?\s*5\d{2}[\s.-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}/;
const KAMYON_YALNIZ = /\b(kamyonet|panelvan|pikap|frigo)\b/i;

export async function ikinciSansTur(limit = 12): Promise<{ denenen: number; yeniIlan: number }> {
  const tercih = await aiTercihleriOku();
  const koridor = new Set([...koridorIlKumesi(tercih.koridorIller), ...tercih.seferCikisIller]);
  const havuz = await prisma.hamMesaj.findMany({
    where: {
      islendi: true,
      denemeSayisi: 1,
      createdAt: { gte: new Date(Date.now() - 3 * 3600e3) },
      OR: SEBEPLER.map((s) => ({ hata: { startsWith: s } })),
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, metin: true, hata: true },
  });
  const secilenler = havuz
    .filter((m) => {
      if (m.metin.length > 3000 || !TELEFON.test(m.metin)) return false;
      if (KAMYON_YALNIZ.test(m.metin) && !/\b(t[ıi]r|13[.,\s]?60|dorse)\b/i.test(m.metin)) return false;
      const iller = new Set(illeriBul(m.metin).filter((il) => koridor.has(il)));
      return iller.size >= 2;
    })
    .slice(0, limit);
  const eskiHata = new Map(secilenler.map((m) => [m.id, m.hata] as const));
  const secilen = secilenler.map((m) => m.id);
  if (secilen.length === 0) return { denenen: 0, yeniIlan: 0 };

  await prisma.hamMesaj.updateMany({
    where: { id: { in: secilen } },
    data: { islendi: false, hata: null },
  });
  const rapor = await kuyrugunuCoz(secilen.length, { mesajIdler: secilen, model: MODEL_HIZLI });
  // AI hiç çalışmadıysa (gece / bütçe / AI kapalı): eski haline döndür, sonra tekrar denenir
  if (rapor.geceErtelendi || (rapor.hata && rapor.cagriSayisi === 0)) {
    for (const [id, hata] of eskiHata) {
      await prisma.hamMesaj.updateMany({ where: { id, islendi: false }, data: { islendi: true, hata } });
    }
    return { denenen: 0, yeniIlan: 0 };
  }
  // Çözülemeyen kalırsa (hata/erken dönüş) kuyruğa düşmesin: işlenmiş say
  await prisma.hamMesaj.updateMany({
    where: { id: { in: secilen }, islendi: false },
    data: { islendi: true, hata: "İkinci şans: çözülemedi", denemeSayisi: 2 },
  });
  // Aynı mesaj bir daha ikinci şansa girmesin (sayaç geri alındıysa bile)
  await prisma.hamMesaj.updateMany({
    where: { id: { in: secilen }, denemeSayisi: { lt: 2 } },
    data: { denemeSayisi: 2 },
  });
  return { denenen: secilen.length, yeniIlan: rapor.yeniIlan };
}
