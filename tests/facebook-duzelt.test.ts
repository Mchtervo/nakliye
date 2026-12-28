import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fbGonderiBayatMi,
  fbGonderiTazeMi,
  fbGorulmusMu,
  fbKilitCalinabilirMi,
  fbYasOkumaBozukMu,
  gorulmeGecerliMi,
} from "../lib/kaynaklar/facebook.ts";
import { fbDevamKaydirilsinMi } from "../lib/kaynaklar/fbRotasyon.ts";
import { ALTIN_ARALIK_MS, NORMAL_ARALIK_MS, VERIMSIZ_ARALIK_MS, YENI_ARALIK_MS, fbKatmanHedefi } from "../lib/kaynaklar/fbRotasyon.ts";

const SAAT = 3600e3;

test("FB kilidi: yaşayan süreç 8-12 dk'lık turda kilidi kaptırmaz", () => {
  const simdi = 1_000_000_000_000;
  assert.equal(fbKilitCalinabilirMi(true, simdi - 12 * 60e3, simdi), false);
  assert.equal(fbKilitCalinabilirMi(true, simdi - 90 * 60e3, simdi), false);
  assert.equal(fbKilitCalinabilirMi(true, undefined, simdi), false);
});

test("FB kilidi: ölü süreç ya da 2 saati aşmış askıdaki süreç kilidi bırakır", () => {
  const simdi = 1_000_000_000_000;
  assert.equal(fbKilitCalinabilirMi(false, simdi - 60e3, simdi), true);
  assert.equal(fbKilitCalinabilirMi(false, undefined, simdi), true);
  assert.equal(fbKilitCalinabilirMi(true, simdi - 2 * SAAT - 1, simdi), true);
});

test("Görülen: yaşı belirsiz/eski gönderi 24 saat boyunca görüldü sayılır", () => {
  const simdi = 1_000_000_000_000;
  assert.equal(gorulmeGecerliMi(simdi - 7 * SAAT, false, simdi), true);
  assert.equal(gorulmeGecerliMi(simdi - 20 * SAAT, undefined, simdi), true);
  assert.equal(gorulmeGecerliMi(undefined, true, simdi), true);
});

test("Görülen: aynı metin taze kartta 6 saatten sonra yeniden görülürse yeni gönderidir", () => {
  const simdi = 1_000_000_000_000;
  assert.equal(gorulmeGecerliMi(simdi - 7 * SAAT, true, simdi), false);
  assert.equal(gorulmeGecerliMi(simdi - 2 * SAAT, true, simdi), true);
});

test("fbGorulmusMu: listede olmayan anahtar görülmemiş", () => {
  assert.equal(fbGorulmusMu(new Set(["a"]), "b", false), false);
  assert.equal(fbGorulmusMu(new Set(["a"]), "a", false), true);
});

test("Yaş okuma bozuk uyarısı: %90 üstü belirsiz ve en az 30 kart", () => {
  assert.equal(fbYasOkumaBozukMu(336, 336), true);
  assert.equal(fbYasOkumaBozukMu(100, 91), true);
  assert.equal(fbYasOkumaBozukMu(100, 90), false);
  assert.equal(fbYasOkumaBozukMu(20, 20), false);
  assert.equal(fbYasOkumaBozukMu(0, 0), false);
});

test("Kalıcı bağlantı zaman metni başlığın önüne eklenince yaş okunur", () => {
  assert.equal(fbGonderiTazeMi("2 s · Ahmet Nakliyat"), true);
  assert.equal(fbGonderiBayatMi("Dün saat 14:20 · Ahmet Nakliyat"), true);
  assert.equal(fbGonderiTazeMi("Ahmet Nakliyat"), false);
  assert.equal(fbGonderiBayatMi("Ahmet Nakliyat"), false);
});

test("Rotasyon: son 7 günde verimsiz NORMAL grup günde ~2 kez okunur", () => {
  const simdi = Date.UTC(2026, 11, 13, 12);
  const eski = new Date(simdi - 30 * 24 * SAAT);
  const grup = { bulunanAdet: 0, sonTarama: new Date(simdi - SAAT), createdAt: eski, hasatKaynak: "FB üye" };
  assert.deepEqual(fbKatmanHedefi(grup, 0, 0, simdi), { katman: "NORMAL", hedefMs: VERIMSIZ_ARALIK_MS });
  assert.deepEqual(fbKatmanHedefi(grup, 1, 0, simdi), { katman: "NORMAL", hedefMs: NORMAL_ARALIK_MS });
  assert.deepEqual(fbKatmanHedefi(grup, 0, 1, simdi), { katman: "NORMAL", hedefMs: NORMAL_ARALIK_MS });
});

test("Rotasyon: ALTIN ve YENİ katmanlar değişmedi", () => {
  const simdi = Date.UTC(2026, 11, 13, 12);
  const eski = new Date(simdi - 30 * 24 * SAAT);
  const grup = { bulunanAdet: 0, sonTarama: new Date(simdi - SAAT), createdAt: eski, hasatKaynak: "FB üye" };
  assert.equal(fbKatmanHedefi(grup, 2, 0, simdi).hedefMs, ALTIN_ARALIK_MS);
  assert.equal(fbKatmanHedefi({ ...grup, bulunanAdet: 5 }, 0, 0, simdi).hedefMs, ALTIN_ARALIK_MS);
  assert.equal(fbKatmanHedefi(grup, 0, 2, simdi).hedefMs, ALTIN_ARALIK_MS);
  assert.equal(fbKatmanHedefi({ ...grup, sonTarama: null }, 0, 0, simdi).hedefMs, YENI_ARALIK_MS);
  assert.equal(fbKatmanHedefi({ ...grup, hasatKaynak: "FB keşif (herkese açık)" }, 0, 0, simdi).hedefMs, YENI_ARALIK_MS);
  assert.equal(fbKatmanHedefi({ ...grup, createdAt: new Date(simdi - 24 * SAAT) }, 0, 0, simdi).hedefMs, YENI_ARALIK_MS);
});

test("grup akışı: eskiye gelince erken durur, yeni yük akıyorsa daha derine iner", () => {
  const d = (adim: number, toplamKart: number, eskiKart: number, sonAdimYeni: number) =>
    fbDevamKaydirilsinMi({ adim, toplamKart, eskiKart, sonAdimYeni });
  assert.equal(d(2, 12, 12, 0), true); // en az 3 adım: üstteki sabit gönderiler yanıltmasın
  assert.equal(d(3, 14, 6, 3), false); // görülmüş kısma gelindi
  assert.equal(d(4, 18, 2, 4), true);
  assert.equal(d(5, 24, 0, 5), true); // hepsi yeni: 5'te durma
  assert.equal(d(8, 40, 2, 4), true);
  assert.equal(d(8, 40, 3, 4), false);
  assert.equal(d(7, 30, 0, 0), false); // sayfa yeni kart vermiyor
  assert.equal(d(5, 4, 0, 1), false); // sakin grup
  assert.equal(d(12, 60, 0, 5), false); // tavan
});
