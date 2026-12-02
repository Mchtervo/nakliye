import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aracKoduBul,
  aracMetniUyuyorMu,
  aracYerAdiMi,
  kucukAracYukuMu,
  standartTirGenislet,
  tirUzunlukMetre,
  type AracTipiKodu,
} from "../lib/arac.ts";
import { parcaYukMu } from "../lib/kaynaklar/parcaYuk.ts";
import { aracKosulu } from "../lib/kaynaklar/filtre.ts";
import type { AiTercihleri } from "../lib/ayarlar.ts";

test("standartTirGenislet: açık/kapalı/tenteli üçlüsü birbirini tamamlar", () => {
  for (const tek of ["SAL_DORSE", "KAPALI_KASA", "TENTELI"] as AracTipiKodu[]) {
    const sonuc = standartTirGenislet([tek]);
    assert.ok(sonuc.includes("TENTELI"), `${tek} -> TENTELI`);
    assert.ok(sonuc.includes("KAPALI_KASA"), `${tek} -> KAPALI_KASA`);
    assert.ok(sonuc.includes("SAL_DORSE"), `${tek} -> SAL_DORSE`);
    assert.equal(sonuc.length, 3);
  }
});

test("standartTirGenislet: frigo / damper / lowbed genişlemez", () => {
  assert.deepEqual(standartTirGenislet(["FRIGO"]), ["FRIGO"]);
  assert.deepEqual(standartTirGenislet(["DAMPER"]), ["DAMPER"]);
  assert.deepEqual(standartTirGenislet(["LOWBED"]), ["LOWBED"]);
  assert.deepEqual(standartTirGenislet([]), []);
});

test("açık dorse seçen üye kapalı, tenteli, açık ve düz tır ilanlarını görür", () => {
  const secim: AracTipiKodu[] = ["SAL_DORSE"];
  assert.equal(aracMetniUyuyorMu("açık dorse", "SAL_DORSE", secim), true);
  assert.equal(aracMetniUyuyorMu("açık kasa", "SAL_DORSE", secim), true);
  assert.equal(aracMetniUyuyorMu("açık tır", "SAL_DORSE", secim), true);
  assert.equal(aracMetniUyuyorMu("kapalı kasa", "KAPALI_KASA", secim), true);
  assert.equal(aracMetniUyuyorMu("kapalı dorse", "KAPALI_KASA", secim), true);
  assert.equal(aracMetniUyuyorMu("kapalı tır", "KAPALI_KASA", secim), true);
  assert.equal(aracMetniUyuyorMu("tenteli 13.60m", "TENTELI", secim), true);
  assert.equal(aracMetniUyuyorMu("tır", null, secim), true);
  assert.equal(aracMetniUyuyorMu("normal tır", null, secim), true);
  assert.equal(aracMetniUyuyorMu("tır / kamyon", null, secim), true);
  assert.equal(aracMetniUyuyorMu(null, null, secim), true);
});

test("tenteli veya kapalı kasa seçen admin/üye diğer standart tır tiplerini de görür", () => {
  for (const secim of [["TENTELI"], ["KAPALI_KASA"]] as AracTipiKodu[][]) {
    assert.equal(aracMetniUyuyorMu("açık dorse", "SAL_DORSE", secim), true);
    assert.equal(aracMetniUyuyorMu("kapalı dorse", "KAPALI_KASA", secim), true);
    assert.equal(aracMetniUyuyorMu("tenteli", "TENTELI", secim), true);
    assert.equal(aracMetniUyuyorMu("tır", null, secim), true);
  }
});

test("alakasız araç tipleri elenmeye devam eder", () => {
  for (const secim of [["SAL_DORSE"], ["KAPALI_KASA"], ["TENTELI"]] as AracTipiKodu[][]) {
    assert.equal(aracMetniUyuyorMu("frigo tır", "FRIGO", secim), false);
    assert.equal(aracMetniUyuyorMu("damperli tır", "DAMPER", secim), false);
    assert.equal(aracMetniUyuyorMu("lowbed", "LOWBED", secim), false);
    assert.equal(aracMetniUyuyorMu("kısadorse", "SAL_DORSE", secim), false);
    assert.equal(aracMetniUyuyorMu("kapalı kamyonet", "KAPALI_KASA", secim), false);
    assert.equal(aracMetniUyuyorMu("10 teker kamyon", "KAMYON", secim), false);
    assert.equal(aracMetniUyuyorMu("13.60 kapalı frigo", null, secim), false);
    assert.equal(aracMetniUyuyorMu("açık lowbed", null, secim), false);
  }
  assert.equal(aracMetniUyuyorMu("tenteli veya frigo tır", null, ["TENTELI"]), true);
});

test("aracKoduBul: açık tır, kapalı dorse, kapalı frigo ve tır/kamyon karışımı doğru çözülür", () => {
  assert.equal(aracKoduBul("açık tır"), "SAL_DORSE");
  assert.equal(aracKoduBul("kapalı dorse"), "KAPALI_KASA");
  assert.equal(aracKoduBul("kapalı tır"), "KAPALI_KASA");
  assert.equal(aracKoduBul("13.60 kapalı frigo"), "FRIGO");
  assert.equal(aracKoduBul("açık lowbed"), "LOWBED");
  assert.equal(aracKoduBul("normal tır"), null);
  assert.equal(aracKoduBul("tır"), null);
  assert.equal(aracKoduBul("tır / kamyon"), null);
  assert.equal(aracKoduBul("kamyon veya tenteli tır"), "TENTELI");
  assert.equal(aracKoduBul("kamyonet"), "KAMYON");
});

test("aracKosulu: DB sorgusu üçlüyü ve kodsuz (düz tır) ilanları kapsar", () => {
  const kosul = aracKosulu({ aracTipleri: ["SAL_DORSE"] } as AiTercihleri);
  assert.ok("OR" in kosul && Array.isArray(kosul.OR));
  const inKodlar = (kosul.OR[1] as { aracTipiKod: { in: string[] } }).aracTipiKod.in;
  assert.ok(inKodlar.includes("SAL_DORSE"));
  assert.ok(inKodlar.includes("KAPALI_KASA"));
  assert.ok(inKodlar.includes("TENTELI"));
  assert.deepEqual(kosul.OR[0], { aracTipiKod: null });
});

test("aracYerAdiMi, konteyner aktarma, kısa dorse olmaz ve hafif komple 13.60 tır kuralları gerçek yükleri elemez", () => {
  assert.equal(aracYerAdiMi("kırkayak"), true);
  assert.equal(aracYerAdiMi("10 teker kırkayak"), true);
  assert.equal(aracYerAdiMi("Mersin Konteyner Limanı"), false);
  assert.equal(aracYerAdiMi("Ankara Kamyon Garajı"), false);
  assert.equal(aracYerAdiMi("İstanbul Kapalıçarşı"), false);

  assert.equal(tirUzunlukMetre("13.60 kapalı"), 13.6);
  assert.equal(aracMetniUyuyorMu("konteynerden aktarma 13.60 tenteli", null, ["TENTELI"]), true);
  assert.equal(aracMetniUyuyorMu("13.60 açık kasa (kısa dorse olmaz)", null, ["TENTELI"]), true);

  // Patron kuralı: 10 tonun altı "komple 13.60" dese bile çekilmez; 1000 kg bigbag birim ağırlığı parça sayılmaz
  assert.equal(
    parcaYukMu(
      { yukTipi: "Paletli plastik", tonaj: 2, nereden: "Ankara", nereye: "Bursa" },
      "ANKARA -> BURSA 13.60 KAPAK AÇMALI KOMPLE TIR 2 TON\n0532 111 22 33"
    ),
    true
  );
  assert.equal(parcaYukMu({ yukTipi: null, tonaj: 9.5, nereden: "Konya", nereye: "Bursa" }, "KONYA - BURSA 13.60 TIR 9.5 TON\n0532 111 22 33"), true);
  assert.equal(parcaYukMu({ yukTipi: null, tonaj: 10, nereden: "Konya", nereye: "Bursa" }, "KONYA - BURSA 13.60 TIR 10 TON\n0532 111 22 33"), false);
  assert.equal(parcaYukMu({ yukTipi: null, tonaj: 25, nereden: "Konya", nereye: "Bursa" }, "KONYA - BURSA 13.60 TIR 25 TON\n0532 111 22 33"), false);
  assert.equal(
    parcaYukMu(
      { yukTipi: "1000 kg bigbag gübre", tonaj: null, nereden: "Mersin", nereye: "Konya" },
      "MERSİN -> KONYA 1000 KG BİGBAG KOMPLE TIR\n0532 111 22 33"
    ),
    false
  );
});

test("küçük kamyonet, Isuzu, on teker, kırkayak ve 1-15 paletlik kapalı araç yükleri kesin elenir", () => {
  const gorsel3 = [
    "KARAER NAKLİYAT",
    "📞 0505 131 3306",
    "▪ İZMİR ÇİĞLİ - ANKARA 3 PALET KAPALI ARAÇ",
    "▪ İZMİR ÇİĞLİ - OSMANİYE BAHÇE 8 PALET 5.500 KG KAPALI ARAÇ",
    "▪ İZMİR ÇİĞLİ - SİLİVRİ 7 PALET 6 TON KAPALI ARAÇ",
    "▪ SANCAKTEPE - DİLOVASI AÇIK ISUZU",
  ].join("\n");

  assert.equal(aracKoduBul("AÇIK ISUZU"), "KAMYON");
  assert.equal(aracKoduBul("kapalı kamyonet"), "KAMYON");
  assert.equal(kucukAracYukuMu({ aracTipi: "AÇIK ISUZU" }, "SANCAKTEPE - DİLOVASI AÇIK ISUZU"), true);
  assert.equal(kucukAracYukuMu({ aracTipi: "on teker" }), true);
  assert.equal(kucukAracYukuMu({ aracTipi: "10 teker açık" }), true);
  assert.equal(kucukAracYukuMu({ aracTipi: "kırkayak" }), true);
  assert.equal(kucukAracYukuMu({ aracTipi: "panelvan" }), true);
  assert.equal(kucukAracYukuMu({ aracTipi: "tır veya kırkayak" }), false);

  assert.equal(
    parcaYukMu({ yukTipi: "3 palet", tonaj: null, nereden: "İzmir Çiğli", nereye: "Ankara" }, gorsel3),
    true
  );
  assert.equal(
    parcaYukMu({ yukTipi: "8 palet", tonaj: 6, nereden: "İzmir Çiğli", nereye: "Osmaniye Bahçe" }, gorsel3),
    true
  );
  assert.equal(
    parcaYukMu({ yukTipi: "7 palet", tonaj: 6, nereden: "İzmir Çiğli", nereye: "Silivri" }, gorsel3),
    true
  );
});

test("yalnız açık dorse: açık/sal/belirsiz tır gelir, yalnız kapalı/tenteli gelmez", () => {
  const u = (m: string) => aracMetniUyuyorMu(m, aracKoduBul(m), ["SAL_DORSE"], true);
  assert.equal(u("13.60 tır lazım"), true);
  assert.equal(u("açık dorse"), true);
  assert.equal(u("açık veya kapalı tır"), true);
  assert.equal(u("kapalı tır"), false);
  assert.equal(u("tenteli 13.60"), false);
  // Aile modu (varsayılan) eskisi gibi hepsini alır
  assert.equal(aracMetniUyuyorMu("kapalı tır", aracKoduBul("kapalı tır"), ["SAL_DORSE"]), true);
});
