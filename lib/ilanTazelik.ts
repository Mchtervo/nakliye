/**
 * İlan tazelik.
 * 30 dk üstü → soluk; 4 saat üstü (son paylaşımdan) → listeden silinir.
 */

import { prisma } from "@/lib/prisma";

export const SOLUK_DK = 30;
/** Panelde kalma süresi: son paylaşımdan 4 saat geçen ilan silinir (patron isteği, 2026-12-02). */
export const ARSIV_DK = 4 * 60;
export const PANEL_TAZELIK_MS = ARSIV_DK * 60 * 1000;
/**
 * "Yeni" ilan sayılma sınırı: 4 saat (WhatsApp kanalları ve sabah yoğunluğunda
 * 2-4 saatlik aktif yüklerin işlenmeden veya ekrana çıkmadan silinmemesi için).
 */
export const YENI_ILAN_MS = 4 * 60 * 60 * 1000;

/**
 * Gece (23:00–07:00 TR) paylaşılan ilanlar sabah şoförler uyanmadan 05:00–06:00'da
 * silinmesin veya panelden/sabah özetinden düşmesin: saat 10:00 TR'ye kadar dün 23:00 TR korunur.
 */
function geceKorumaliSinir(normalSinir: Date, simdi = new Date()): Date {
  const trMs = simdi.getTime() + 3 * 60 * 60 * 1000;
  const tr = new Date(trMs);
  const trSaat = tr.getUTCHours();
  if (trSaat >= 0 && trSaat < 10) {
    const bugun00UtcMs = Date.UTC(tr.getUTCFullYear(), tr.getUTCMonth(), tr.getUTCDate()) - 3 * 60 * 60 * 1000;
    const dun23TrMs = bugun00UtcMs - 60 * 60 * 1000;
    if (dun23TrMs < normalSinir.getTime()) {
      return new Date(dun23TrMs);
    }
  }
  return normalSinir;
}

export function beklemeDakika(tarih: Date | string): number {
  const t = typeof tarih === "string" ? new Date(tarih) : tarih;
  return Math.max(0, Math.floor((Date.now() - t.getTime()) / 60_000));
}

/** Kartta büyük gösterilen süre: "12 dk", "1 sa 20 dk", "3 sa" */
export function beklemeBuyuk(tarih: Date | string): string {
  const dk = beklemeDakika(tarih);
  if (dk < 1) return "şimdi";
  if (dk < 60) return `${dk} dk`;
  const sa = Math.floor(dk / 60);
  const kalan = dk % 60;
  if (sa < 24) {
    return kalan > 0 ? `${sa} sa ${kalan} dk` : `${sa} sa`;
  }
  const gun = Math.floor(sa / 24);
  return `${gun} gün`;
}

export function solukMu(tarih: Date | string): boolean {
  return beklemeDakika(tarih) >= SOLUK_DK;
}

export function arsivlikMi(tarih: Date | string): boolean {
  return beklemeDakika(tarih) >= ARSIV_DK;
}

/** "Yeni" sayılan en eski paylaşım anı (şimdi − 4 saat; sabah 10:00 TR'ye kadar gece ilanlarını da korur). */
export function yeniIlanSinir(tarih = new Date()): Date {
  return geceKorumaliSinir(new Date(tarih.getTime() - YENI_ILAN_MS), tarih);
}

export function panelTazeSinir(tarih = new Date()): Date {
  return geceKorumaliSinir(new Date(tarih.getTime() - PANEL_TAZELIK_MS), tarih);
}

/**
 * Panel / plan varsayılan: son 6 saat + arşiv/elenmiş değil.
 * sonGorulme VEYA createdAt taze.
 */
export function panelTazeKosulu() {
  const sinir = panelTazeSinir();
  return {
    AND: [
      {
        OR: [{ createdAt: { gte: sinir } }, { sonGorulme: { gte: sinir } }],
      },
      { durum: { notIn: ["ARSIV", "ELENDI"] } },
    ],
  };
}

/**
 * 6 saattir görülmeyen ilanları siler (gece 23:00 sonrası ilanları sabah 10:00 TR'ye kadar korur).
 * Eşik sonGorulme: aynı yük tekrar düşerse süre yenilenir.
 * Yüke dönmüş ve alınmış kayıtlar kalır.
 */
export async function eskiIlanlariArsivle(): Promise<number> {
  const simdi = new Date();
  const sinir = geceKorumaliSinir(new Date(simdi.getTime() - ARSIV_DK * 60 * 1000), simdi);
  const r = await prisma.yukIlani.deleteMany({
    where: {
      durum: { notIn: ["YUKE_DONDU", "ALINDI"] },
      sonGorulme: { lt: sinir },
      // Butonla WhatsApp'tan sorulan ilan 24 saat silinmez (cevap takibi ve bildirim linki için)
      waGorusmeler: { none: { manuel: true, createdAt: { gte: new Date(simdi.getTime() - 24 * 60 * 60 * 1000) } } },
    },
  });
  const telsiz = await prisma.yukIlani.deleteMany({
    where: {
      durum: { notIn: ["YUKE_DONDU", "ALINDI"] },
      OR: [{ telefon: null }, { telefon: "" }],
    },
  });
  return r.count + telsiz.count;
}

/** 6 saat kuralında eski ilan geri getirilmez. */
export async function arsivdenCanlandir(): Promise<number> {
  return 0;
}
