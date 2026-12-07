import { test } from "node:test";
import assert from "node:assert/strict";
import { kaliteRedSebebi, satirAracRedSebebi } from "@/lib/kaynaklar/kaliteKapisi";

const ilan = (c: string, v: string, n = c, y = v, kod: string | null = null) =>
  ({ cikisIl: c, varisIl: v, nereden: n, nereye: y, aracTipiKod: kod });

test("aynı il içi elenir", () => {
  assert.equal(kaliteRedSebebi(ilan("Ankara", "Ankara", "Gölbaşı", "Sincan"), "Ankara Gölbaşı - Sincan (Temelli) 0-25 ton açık tır 0539 898 1908", null), "aynı il içi");
});

test("40 ayak / 10 teker satırı AI 'tır' dese de elenir", () => {
  const m = "İZMİR-KONYA 10 TEKER/40 AYAK\nİZMİR-SAKARYA 10 TEKER/40 AYAK\nİZMİR-ANKARA 10 TEKER\nACAR LOJİSTİK 0538 788 74 37";
  assert.ok(kaliteRedSebebi(ilan("İzmir", "Sakarya", "İzmir", "Sakarya", "TENTELI"), m, "İZMİR-SAKARYA 10 TEKER/40 AYAK"));
  assert.ok(satirAracRedSebebi("Bursa k beyden menemen gerenköy k ayak 05339394314"));
});

test("kısa dorse ve küçük metre elenir, 13.60 kalır", () => {
  assert.equal(satirAracRedSebebi("KONYA MERKEZ DEN BALIKESİR TIR KISA"), "kısa dorse");
  assert.ok(satirAracRedSebebi("Tuzla—Ankara saray 3 metre kapalı araca Hemen yükler"));
  assert.equal(satirAracRedSebebi("Ankara- bolu kıbrıscık 13.60 tır veya kısa Dorse Çuvallı yem"), null);
  assert.equal(satirAracRedSebebi("Konya dan ankara 13.60. tır 0532 681 70 33"), null);
});

test("frigo: yalnız frigo elenir, 'kapalı veya thermo king' kalır", () => {
  assert.equal(satirAracRedSebebi("Adana Kozan Ankara 13.60 frigo"), "frigo");
  assert.equal(satirAracRedSebebi("Ankara Hal 13,60 metre kapalı dorse veya Thermo King (frigorifik) TIR"), null);
  const m = "# 8.12.2026 #\nBugün Balıkesir Susurluk Yüklemeli + 4 Derece FRİGO TIR\n1 tır - Bursa\n1 tır - Ankara + Çankırı\n0532 000 00 00";
  assert.ok(kaliteRedSebebi(ilan("Balıkesir", "Ankara", "Susurluk", "Ankara"), m, "1 tır - Ankara + Çankırı"));
});

test("satılık ilanı elenir", () => {
  assert.equal(kaliteRedSebebi(ilan("Sakarya", "Ankara"), "#Satılık kapora yandı su ısıtıcı ANKARA KARAPÜRCEK DEN ELDEN TESLİM 0545 881 0173", null), "satılık ilanı");
});

test("normal tek tır ilanı geçer", () => {
  const m = "Eskişehir Kaymaz dan Ankara Sincan 1arac 1360 25 ton 600 + Özbaşkent nakliyat 0532 5831978";
  assert.equal(kaliteRedSebebi(ilan("Eskişehir", "Ankara", "Kaymaz", "Sincan", "TENTELI"), m, m), null);
  const k = "Yükleme DERİNCE Teslimat ANKARA GÖLBAŞI 2 KAPALI TİR YARIN SABAHTAN YÜKLEME";
  assert.equal(kaliteRedSebebi(ilan("Kocaeli", "Ankara", "Derince", "Gölbaşı", "KAPALI_KASA"), k, null), null);
});

test("13.60 izni olan listede kısa geçer; '8 M direk' küçük kasa sayılmaz", () => {
  const m = "MERSİN SERBEST BOLGE YUKLEME13.60 ACİK KAPALİ TIRLARA KİSA DORSELERE OLUR0553 068 01 01\nAfyon - Sandıklı\nKütahya - Merkez";
  assert.equal(satirAracRedSebebi("Kütahya - Merkez", m), null);
  assert.equal(satirAracRedSebebi("POLATLI YUKLER GEBZE 8 M 24 TANE DİREK"), null);
  assert.ok(satirAracRedSebebi("KÖRFEZ—ÇEKMEKÖY 4 METRE 8-10 TON SON ARAÇLAR"));
});

test("liste: alt satırda palet/kg olan parça yük ve frigo başlıklı liste elenir", () => {
  const m = "Çorlu --》Muş (merkez)\n3 ton çuvalı kumaş\nİzmir (menderes) -》Bayburt (merkez)\n1 koli 450x30x25  60kg\nMersin (kargıpınarı) --》 Çekmeköy\n1 palet 500kg\n0551 847 48 05";
  assert.ok(kaliteRedSebebi(ilan("Mersin", "İstanbul", "Mersin", "Çekmeköy"), m, "Mersin (kargıpınarı) --》 Çekmeköy"));
  const f = "# 8.12.2026 #\nBugün  Balıkesir Susurluk Yüklemeli\n+ 4 Derece\nFRİGO TIR\n1 tır - Avrupa\n1 tır - Bursa\n1 tır - Ankara + Çankırı\nBerkun : 0539 409 90 08";
  assert.ok(kaliteRedSebebi(ilan("Balıkesir", "Ankara", "Susurluk", "Ankara"), f, "1 tır - Ankara + Çankırı"));
  const t = "Tuzla—Ankara saray\n3 metre kapalı araca Hemen yükler\nAnkara.sincan—Van erçiş 10 teker\n0530 572 84 78";
  assert.ok(kaliteRedSebebi(ilan("İstanbul", "Ankara", "Tuzla", "Ankara"), t, "Tuzla—Ankara saray"));
});
