/**
 * Birden çok WhatsApp hattı aynı davet havuzunu okur. Aynı daveti iki hat aynı anda
 * denemesin diye davet, sonHata alanına yazılan bir işaretle atomik sahiplenilir
 * (şema değişmez; durum ADAY kalır). Süreç çökerse işaret DAVET_SAHIP_SURE_MS sonra bayatlar
 * ve davet yeniden seçilebilir. Saf yardımcılar (DB yok) — testlenebilir.
 */
export const DAVET_SAHIP_ONEK = "Deneniyor (hat ";
export const DAVET_SAHIP_SURE_MS = 10 * 60 * 1000;

export function davetSahiplikNotu(hat: string, simdi: number = Date.now()): string {
  return `${DAVET_SAHIP_ONEK}${hat || "1"}) @${simdi}`;
}

/** sonHata taze bir sahiplenme işareti mi (başka hat şu an bu daveti deniyor)? */
export function davetSahiplikTaze(sonHata: string | null | undefined, simdi: number = Date.now()): boolean {
  if (!sonHata || !sonHata.startsWith(DAVET_SAHIP_ONEK)) return false;
  const m = /@(\d{10,})$/.exec(sonHata);
  if (!m) return false;
  const zaman = Number(m[1]);
  return simdi - zaman < DAVET_SAHIP_SURE_MS && zaman - simdi < DAVET_SAHIP_SURE_MS;
}

/** Öbür hat üyeyken kapatılan davetin notu; jid sonradan yeniden açmak için saklanır. */
export const DIGER_HAT_UYE_NOTU = "Diğer okuyucu numara üye (geri açılabilir): ";

export function digerHatUyeNotu(jid: string): string {
  return `${DIGER_HAT_UYE_NOTU}${jid}`;
}

export function digerHatUyeNotuJid(sonHata: string | null | undefined): string | null {
  if (!sonHata || !sonHata.startsWith(DIGER_HAT_UYE_NOTU)) return null;
  const jid = sonHata.slice(DIGER_HAT_UYE_NOTU.length).trim();
  return jid.endsWith("@g.us") ? jid : null;
}

/**
 * Bir hat gruptan çıkarken ortak kaydı PASIF yapmalı mı? Başka hat hâlâ üyeyse hayır:
 * kayıt AKTIF kalır, öbür hat okumaya devam eder (ve verimsizse kendi turunda çıkar).
 */
export function cikistaPasifYap(hedef: string, digerHat: Set<string>): boolean {
  if (hedef.endsWith("@newsletter")) return true;
  return !digerHat.has(hedef);
}

/** Hatlar aynı anda başlıyor (auto-deploy); zamanlayıcılar hat başına kaydırılır (hat 1: 0, hat 2: 7 dk, hat 3: 14 dk). */
export function hatKaydirmaMs(hat: string, adimMs: number = 7 * 60 * 1000): number {
  const n = Number(hat);
  if (!Number.isFinite(n) || n <= 1) return 0;
  return Math.min(n - 1, 4) * adimMs;
}
