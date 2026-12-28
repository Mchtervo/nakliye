import { test } from "node:test";
import assert from "node:assert/strict";
import { baslikMetni, kaliteRedSebebi, satirAracRedSebebi, satirStandartTirMi } from "@/lib/kaynaklar/kaliteKapisi";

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

test("Anadolu yakası satırı, alttaki Avrupa satırı yüzünden elenmez", () => {
  const m = "MERSİN DEPO YÜKLER\nSULTANBEYLİ TIR\nESENYURT TIR\nYÜK PALETLİ PORTAKAL\n0532 000 00 00";
  assert.equal(kaliteRedSebebi(ilan("Mersin", "İstanbul", "Mersin", "Sultanbeyli"), m, "SULTANBEYLİ TIR"), null);
  assert.equal(kaliteRedSebebi(ilan("Mersin", "İstanbul", "Mersin", "Esenyurt"), m, "ESENYURT TIR"), "İstanbul Avrupa yakası");
  const a = "AKSARAY SULTANHANI YÜKLEME\nİST.ANADOLU 13.60\nİST.AVRUPA 13.60\nGEBZE 13.60\n0532 000 00 00";
  assert.equal(kaliteRedSebebi(ilan("Aksaray", "İstanbul", "Aksaray Sultanhanı", "İstanbul Anadolu", "TENTELI"), a, "İST.ANADOLU 13.60"), null);
  // Rota satırı düz İstanbul, alt satır semti söylüyor: eskisi gibi elenir
  const t = "Ankara - İstanbul tır\nboşaltma Esenyurt\n0532 000 00 00";
  assert.equal(kaliteRedSebebi(ilan("Ankara", "İstanbul"), t, "Ankara - İstanbul tır"), "İstanbul Avrupa yakası");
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

test("09.12 denetimi: damper/dökme, hafif tonaj başlığı, 40ayak, '9 METRE', yer ilanı elenir", () => {
  const d = "SÖKE BIÇAKÇILAR➜MERSİN ÇİMSA\nDökme Maden • Sınırsız Damper\n0532 000 00 00";
  assert.ok(kaliteRedSebebi(ilan("Aydın", "Mersin", "Söke", "Mersin"), d, "SÖKE BIÇAKÇILAR➜MERSİN ÇİMSA"));
  const k = "13.60 YÜKLER\nKayseri Çorum\nSungurlu\nDamperli\n0532 000 00 00";
  assert.ok(kaliteRedSebebi(ilan("Kayseri", "Çorum", "Kayseri", "Sungurlu"), k, "Kayseri Çorum"));
  const h = "HAFİF TONAJ 0-2 TON, TENTE-FRİGO FARKETMEZ\nTarsus - Ankara\nTarsus - Çorum\n0532 000 00 00";
  assert.ok(kaliteRedSebebi(ilan("Mersin", "Ankara", "Tarsus", "Ankara"), h, "Tarsus - Ankara"));
  assert.ok(satirAracRedSebebi("Salihli den torbalı 40ayak"));
  assert.ok(satirAracRedSebebi("KAYSERİ >>>> TARSUS + MUT 9 METRE"));
  assert.ok(satirAracRedSebebi("Ankara İstanbul arası iki euro palet yerim var"));
  // tenteli tır için damper yazısı olmayan normal ilan geçer
  assert.equal(satirAracRedSebebi("Gebze - Ankara 13.60 tenteli 25 ton"), null);
  assert.equal(satirAracRedSebebi("Kocaeli Dilovası - Ankara tır dökme değil paletli, tenteli"), null);
});

test("yön ters elenir; Avrupa yakası semti elenir (18.12 karar)", () => {
  const m = "Aydın Çine çıkışlı Afyon Bolvadin için 13.60 tır 0532 000 00 00";
  assert.ok(kaliteRedSebebi(ilan("Afyonkarahisar", "Aydın", "Bolvadin", "Çine"), m, null));
  assert.equal(kaliteRedSebebi(ilan("Aydın", "Afyonkarahisar", "Çine", "Bolvadin"), m, null), null);
  const a = "Kırşehir İstanbul\nEsenler\n13.60 tır\n0532 000 00 00";
  assert.ok(kaliteRedSebebi(ilan("Kırşehir", "İstanbul", "Kırşehir", "İstanbul"), a, "Kırşehir İstanbul"));
});

test("AI'ın bölemediği oksuz güzergâh kodla bölünür", async () => {
  const { ikiIlliSatiriBol } = await import("@/lib/ai/ilanCozumle");
  assert.deepEqual(ikiIlliSatiriBol("Sakarya hendek Hatay 13,60 açık")?.varisIl, "Hatay");
  assert.equal(ikiIlliSatiriBol("Ankara'ya Gebze'den yük")?.cikisIl, "Kocaeli");
  assert.equal(ikiIlliSatiriBol("Ankara tır"), null);
});

test("birleşik mesajda başka firmanın '0.2 TON' satırı alttaki tır ilanına başlık sayılmaz (13.12 #145104)", () => {
  const m = [
    "PAZARTESİ SARAR",
    "14 TON KOPLE TIR",
    "0501 152 50 45 BOZDEMİR TAŞIMA",
    "PAZARTESİ SARAR",
    "KARAMAN YÜKLER KONYA 0.2 TON 13.60 TENTELİ ARAÇ YÜKLENİR",
    "0501 152 50 45",
    "AFYON - UŞAK 13.60 AÇIK TIR 25 TON",
    "İrtibat: 05437883244",
  ].join("\n");
  assert.equal(
    kaliteRedSebebi(ilan("Afyonkarahisar", "Uşak", "Afyon", "Uşak", "ACIK"), m, "AFYON - UŞAK 13.60 AÇIK TIR 25 TON"),
    null
  );
  // Başlık, ilanın üstündeki en yakın telefon satırından başlar
  assert.equal(baslikMetni(m, "AFYON - UŞAK 13.60 AÇIK TIR 25 TON"), "0501 152 50 45");
});

test("tek firmanın 'HAFİF TONAJ' başlıklı listesinde alt rota satırları da elenir", () => {
  const m = "HAFİF TONAJ 0-2 TON YÜKLER\nANKARA - BURSA\nKONYA - İZMİR\nESKİŞEHİR - MANİSA\nAKYOL NAKLİYAT 0532 111 22 33";
  assert.equal(kaliteRedSebebi(ilan("Eskişehir", "Manisa"), m, "ESKİŞEHİR - MANİSA"), "parça / hafif tonaj (başlık)");
  const t = "0532 111 22 33 AKYOL NAKLİYAT HAFİF TONAJ\nANKARA - BURSA\nKONYA - İZMİR\nDİĞER 0544 222 33 44";
  assert.equal(kaliteRedSebebi(ilan("Konya", "İzmir"), t, "KONYA - İZMİR"), "parça / hafif tonaj (başlık)");
});

test("ilanın kendi satırı tırı kabul ediyorsa listeden bulaşan araç etiketi elemez", () => {
  const damperListe = "Kütahya Seyitömer - Kırşehir damperli araç\nDüzce - Afyon Bolvadin uzun tır\nBursa - Uşak damperli araç\n0532 000 00 00";
  assert.equal(satirStandartTirMi(damperListe, "Düzce - Afyon Bolvadin uzun tır", ["Düzce", "Afyonkarahisar"]), true);
  assert.equal(satirStandartTirMi(damperListe, "Bursa - Uşak damperli araç", ["Bursa", "Uşak"]), false);
  const secenek = "KÜTAHYA TUNÇBİLEK ➜ KAYSERİ MERKEZ\n13.60 UZUN – KISA / DAMPER FARK ETMEZ\n0532 000 00 00";
  assert.equal(satirStandartTirMi(secenek, "KÜTAHYA TUNÇBİLEK ➜ KAYSERİ MERKEZ", ["Kütahya", "Kayseri"]), true);
  const baslik = "SERAMİK SEVKİYATIMIZ\nKısa Dorse, Uzun Dorse Farketmez\nİZMİR-KEMALPAŞA İSTANBUL Basar\n0532 000 00 00";
  assert.equal(satirStandartTirMi(baslik, "İZMİR-KEMALPAŞA İSTANBUL Basar", ["İzmir", "İstanbul"]), true);
  assert.equal(satirStandartTirMi("x", "KONYA EREĞLİ ANKARA ÇUBUK AÇIK KAPALI DAMPERLİ TIR", ["Konya", "Ankara"]), true);
  // Tır dışı kalanlar
  assert.equal(satirStandartTirMi("KÜTAHYA ➡️ DÜZCE\nDAMPERLİ 5 ARAÇ", "KÜTAHYA ➡️ DÜZCE", ["Kütahya", "Düzce"]), false);
  assert.equal(satirStandartTirMi("KÜTAHYA ➡️ DÜZCE TIR\nDAMPERLİ 5 ARAÇ", "KÜTAHYA ➡️ DÜZCE TIR", ["Kütahya", "Düzce"]), false);
  assert.equal(satirStandartTirMi("x", "KAYSERİ ➡️ SAKARYA HENDEK 13 60 AÇIK DAMPERLİ TIR", ["Kayseri", "Sakarya"]), false);
  assert.equal(satirStandartTirMi("x", "ANKARA KAZAN ➡️ MERSIN KISA DORSE", ["Ankara", "Mersin"]), false);
  assert.equal(satirStandartTirMi("x", "Adana Ankara 13.60 frigo", ["Adana", "Ankara"]), false);
});

test("'Kısa dorse uyar' seçenektir, 'TIR KISA' değildir", () => {
  assert.equal(satirAracRedSebebi("Konya Karapınar - Kayseri TIR Açık / Kısa dorse uyar"), null);
  assert.equal(satirAracRedSebebi("KONYA MERKEZ DEN BALIKESİR TIR KISA"), "kısa dorse");
});
