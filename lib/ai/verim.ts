/**
 * Yapay zekâ verimi (yönetim paneli): ilan okuma ne tutuyor, önbellek ne kadar tasarruf ettiriyor,
 * ilanları ne kadar doğru okuyor (gece doğruluk testi: scripts/cron-ilan-dogruluk.ts → AiAnaliz "DOGRULUK").
 */
import { anaPrisma } from "@/lib/prismaAna";
import { trGunBaslangici } from "@/lib/ai/butce";
import { maliyetHesapla } from "@/lib/ai/maliyet";

export type VerimGunu = {
  gun: string; // "03.12"
  maliyetMikro: number;
  cagri: number;
  mesaj: number;
  /** O gün kaydedilen ilan (eskiler 6 saatte silindiği için yalnız bugün anlamlı) */
  ilan: number;
  /** 0-1; null = o gün ölçüm yok (sütun yeni) */
  onbellekOrani: number | null;
};

export type DogrulukAlani = { ad: string; dogru: number; toplam: number };
export type DogrulukRaporu = {
  tarih: string;
  ornek: number;
  alanlar: DogrulukAlani[];
  hatalar: { rota: string; alan: string; kayitli: string; dogrusu: string }[];
};

/** Gece eleme denetimi (scripts/cron-eleme-denetim.ts → AiAnaliz "ELEME"): elenenlerde kaçan koridor yükü. */
export type ElemeRaporu = {
  tarih: string;
  elenen: number;
  bakilan: number;
  yanlis: number;
  sebepler: { ad: string; bakilan: number; yanlis: number }[];
  yanlislar: { sebep: string; rota: string; metin: string }[];
};

export type AiVerim = {
  gunler: VerimGunu[];
  toplamMikro: number;
  binMesajMikro: number | null;
  onbellekOrani: number | null;
  onbellekTasarrufMikro: number;
  dogruluk: DogrulukRaporu | null;
  eleme: ElemeRaporu | null;
  elemeKalip: string | null;
};

const gunEtiket = (d: Date) => new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit" }).format(d);

export async function aiVerimi(gunSayisi = 7): Promise<AiVerim> {
  const bas = trGunBaslangici(new Date(Date.now() - (gunSayisi - 1) * 864e5));
  const [cagrilar, mesajlar, ilanlar, rapor, elemeKayit, kalipKayit] = await Promise.all([
    anaPrisma.aiCagri.findMany({
      where: { zaman: { gte: bas }, kaynak: { startsWith: "ilanCozumle" } },
      select: { zaman: true, maliyetMikro: true, girdiToken: true, onbellekOkunan: true, onbellekYazilan: true, model: true },
    }),
    anaPrisma.hamMesaj.findMany({ where: { createdAt: { gte: bas } }, select: { createdAt: true } }),
    anaPrisma.yukIlani.findMany({ where: { createdAt: { gte: bas } }, select: { createdAt: true } }),
    anaPrisma.aiAnaliz.findFirst({ where: { tur: "DOGRULUK" }, orderBy: { tarih: "desc" } }),
    anaPrisma.aiAnaliz.findFirst({ where: { tur: "ELEME" }, orderBy: { tarih: "desc" } }),
    anaPrisma.aiAnaliz.findFirst({ where: { tur: "ELEME_KALIP" }, orderBy: { tarih: "desc" } }),
  ]);

  const harita = new Map<string, VerimGunu & { okunan: number; ham: number }>();
  for (let i = 0; i < gunSayisi; i++) {
    const g = gunEtiket(new Date(bas.getTime() + i * 864e5 + 12 * 3600e3));
    harita.set(g, { gun: g, maliyetMikro: 0, cagri: 0, mesaj: 0, ilan: 0, onbellekOrani: null, okunan: 0, ham: 0 });
  }
  let tasarruf = 0;
  for (const c of cagrilar) {
    const s = harita.get(gunEtiket(c.zaman));
    if (!s) continue;
    s.maliyetMikro += c.maliyetMikro;
    s.cagri += 1;
    if (c.model.startsWith("claude:") && (c.onbellekOkunan > 0 || c.onbellekYazilan > 0)) {
      // girdiToken = düz + 0,1×okunan + 1,25×yazılan (lib/ai/claude.ts) → düz girdi geri bulunur
      const duz = Math.max(0, c.girdiToken - Math.round(c.onbellekOkunan * 0.1 + c.onbellekYazilan * 1.25));
      s.okunan += c.onbellekOkunan;
      s.ham += duz + c.onbellekOkunan + c.onbellekYazilan;
      // önbellek olmasa okunan kısım tam girdi fiyatı ödenirdi → fark 0,9 × okunan × girdi fiyatı
      tasarruf += maliyetHesapla({ model: c.model, girdiToken: Math.round(c.onbellekOkunan * 0.9), ciktiToken: 0 });
    }
  }
  for (const m of mesajlar) {
    const s = harita.get(gunEtiket(m.createdAt));
    if (s) s.mesaj += 1;
  }
  for (const y of ilanlar) {
    const s = harita.get(gunEtiket(y.createdAt));
    if (s) s.ilan += 1;
  }
  const gunler = [...harita.values()].map(({ okunan, ham, ...g }) => ({ ...g, onbellekOrani: ham > 0 ? okunan / ham : null }));
  const toplamMikro = gunler.reduce((t, g) => t + g.maliyetMikro, 0);
  const mesaj = gunler.reduce((t, g) => t + g.mesaj, 0);
  const tumOkunan = [...harita.values()].reduce((t, g) => t + g.okunan, 0);
  const tumHam = [...harita.values()].reduce((t, g) => t + g.ham, 0);

  let dogruluk: DogrulukRaporu | null = null;
  if (rapor?.veriJson) {
    try {
      dogruluk = JSON.parse(rapor.veriJson) as DogrulukRaporu;
    } catch {
      dogruluk = null;
    }
  }
  let eleme: ElemeRaporu | null = null;
  if (elemeKayit?.veriJson) {
    try {
      eleme = JSON.parse(elemeKayit.veriJson) as ElemeRaporu;
    } catch {
      eleme = null;
    }
  }
  return {
    gunler,
    toplamMikro,
    binMesajMikro: mesaj > 0 ? (toplamMikro / mesaj) * 1000 : null,
    onbellekOrani: tumHam > 0 ? tumOkunan / tumHam : null,
    onbellekTasarrufMikro: Math.round(tasarruf),
    dogruluk,
    eleme,
    elemeKalip: kalipKayit?.metin ?? null,
  };
}
