import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aracKoduBul,
  aracMetniUyuyorMu,
  standartTirGenislet,
  type AracTipiKodu,
} from "../lib/arac.ts";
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
