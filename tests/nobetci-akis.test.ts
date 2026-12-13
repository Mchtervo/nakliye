import { test } from "node:test";
import assert from "node:assert/strict";
import { akisSorunlari, susturmaDamgasi, telegramKanalBozuk, waHatBagliVar } from "../lib/kaynaklar/akisDenetim.ts";
import { periYonlendirmeHedefi } from "../lib/periYonlendirme.ts";

const SIMDI = Date.parse("2026-12-13T12:00:00Z");
const nabiz = (ad: string, durum: string, dkOnce: number) => ({
  anahtar: `daemon_nabiz_${ad}`,
  deger: JSON.stringify({ durum, zaman: new Date(SIMDI - dkOnce * 60_000).toISOString() }),
});

test("ek hat (whatsapp:2) BAGLI ve taze ise WA bağlı sayılır", () => {
  assert.equal(waHatBagliVar([nabiz("telegram", "BAGLI", 1), nabiz("whatsapp:2", "BAGLI", 1)], SIMDI), true);
});

test("bayat nabız, KOPTU hat ya da yalnız telegram → WA bağlı değil", () => {
  assert.equal(waHatBagliVar([nabiz("whatsapp:2", "BAGLI", 30)], SIMDI), false);
  assert.equal(waHatBagliVar([nabiz("whatsapp:3", "KOPTU", 1)], SIMDI), false);
  assert.equal(waHatBagliVar([nabiz("telegram", "BAGLI", 1)], SIMDI), false);
  assert.equal(waHatBagliVar([{ anahtar: "daemon_nabiz_whatsapp", deger: "bozuk" }], SIMDI), false);
});

test("12-13.12 senaryosu: FB yazıyor, WA bağlı ama 0 mesaj → wa_akis_durdu", () => {
  const s = akisSorunlari({ trSaat: 14, waBagli: true, wa: 0, fb: 150, fb24: 2000 });
  assert.deepEqual(s.map((x) => x.kod), ["wa_akis_durdu"]);
});

test("WA bilinçli kapalı (bağlı hat yok) ya da gece → WA uyarısı yok", () => {
  assert.equal(akisSorunlari({ trSaat: 14, waBagli: false, wa: 0, fb: 10, fb24: 10 }).length, 0);
  assert.equal(akisSorunlari({ trSaat: 2, waBagli: true, wa: 0, fb: 0, fb24: 10 }).length, 0);
});

test("FB: gündüz 10-21 arası 90 dk sessizse uyarır; hiç çalışmıyorsa (24 saatte 0) ve sabah erken susar", () => {
  assert.deepEqual(akisSorunlari({ trSaat: 15, waBagli: true, wa: 5, fb: 0, fb24: 900 }).map((x) => x.kod), ["fb_akis_durdu"]);
  assert.equal(akisSorunlari({ trSaat: 15, waBagli: true, wa: 5, fb: 0, fb24: 0 }).length, 0);
  assert.equal(akisSorunlari({ trSaat: 9, waBagli: true, wa: 5, fb: 0, fb24: 900 }).length, 0);
});

test("susturma: başarılı gönderim tam süre, başarısız 30 dk sonra yeniden dene", () => {
  const T = 3 * 3600_000, D = 30 * 60_000;
  assert.equal(susturmaDamgasi(true, SIMDI, T, D), SIMDI);
  const damga = susturmaDamgasi(false, SIMDI, T, D);
  // 29 dk sonra hâlâ susuyor, 30 dk sonra yeniden denenir
  assert.ok(SIMDI + 29 * 60_000 - damga < T);
  assert.ok(SIMDI + 30 * 60_000 - damga >= T);
});

test("Telegram 403 engel tanınır, geçici ağ hatası tanınmaz", () => {
  assert.equal(telegramKanalBozuk('Telegram 403: {"ok":false,"description":"Forbidden: bot was blocked by the user"}'), true);
  assert.equal(telegramKanalBozuk("Telegram 400: Bad Request: chat not found"), true);
  assert.equal(telegramKanalBozuk("fetch failed"), false);
  assert.equal(telegramKanalBozuk(null), false);
});

test("Peri yönlendirme: alan adı → peri.<alan>, IP/localhost → PERI_HOST ya da yönlendirme yok", () => {
  assert.equal(periYonlendirmeHedefi("195.85.207.64.nip.io", "/peri", "?a=1"), "https://peri.195.85.207.64.nip.io/peri?a=1");
  assert.equal(periYonlendirmeHedefi("127.0.0.1:3200", "/peri/wiki", ""), null);
  assert.equal(periYonlendirmeHedefi("localhost:3200", "/peri", ""), null);
  assert.equal(periYonlendirmeHedefi("[::1]:3200", "/peri", ""), null);
  assert.equal(periYonlendirmeHedefi("195.85.207.64", "/peri", "", "peri.195.85.207.64.nip.io"), "https://peri.195.85.207.64.nip.io/peri");
});
