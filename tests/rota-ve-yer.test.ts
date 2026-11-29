import { test } from "node:test";
import assert from "node:assert/strict";
import { ilBul, illeriBul } from "../lib/iller.ts";
import { acikYonBul, hamRotalariCikar, satirYonuSec } from "../lib/kaynaklar/onDedup.ts";
import { elemeSebebi } from "../lib/kaynaklar/onFiltre.ts";

test("illeriBul: çok kelimeli OSB sonda olsa da metindeki geçiş sırasını korur", () => {
  assert.deepEqual(illeriBul("Gebze'den Ankara Ostim OSB'ye tır"), ["Kocaeli", "Ankara"]);
  assert.deepEqual(illeriBul("Başkent OSB'den İkitelli OSB'ye"), ["Ankara", "İstanbul"]);
  assert.deepEqual(illeriBul("Karadeniz Ereğli'den Bursa'ya"), ["Zonguldak", "Bursa"]);
});

test("ilBul: uzun kelimelerin içindeki alt dizgeleri yanlış il sanmaz", () => {
  assert.equal(ilBul("Aydınlıkevler"), "Ankara");
  assert.equal(ilBul("Tuzla Aydınlı"), "İstanbul");
  assert.equal(ilBul("aydınlatma malzemesi"), null);
  assert.equal(ilBul("Ferhatpaşa"), "İstanbul");
});

test("satirYonuSec ve acikYonBul: ters yazılmış Türkçe çıkış/varış yönünü düzeltir", () => {
  assert.deepEqual(satirYonuSec("İzmir'e Ankara'dan 13.60 tır", "İzmir", "Ankara"), {
    cikisIl: "Ankara",
    varisIl: "İzmir",
  });
  assert.deepEqual(acikYonBul("İzmir'e Ankara'dan 13.60 tır"), {
    cikisIl: "Ankara",
    varisIl: "İzmir",
  });
  assert.deepEqual(acikYonBul("Bursa iner Konya yükler 25 ton"), {
    cikisIl: "Konya",
    varisIl: "Bursa",
  });
  assert.deepEqual(acikYonBul("Gebze teslim Başkent OSB çıkışlı"), {
    cikisIl: "Ankara",
    varisIl: "Kocaeli",
  });
  assert.deepEqual(acikYonBul("Ankara'dan İzmir'e komple tır"), {
    cikisIl: "Ankara",
    varisIl: "İzmir",
  });
});

test("hamRotalariCikar: çok kelimeli ve ters yönlü satırlarda doğru çıkış→varış üretir", () => {
  const r1 = hamRotalariCikar("Gebze'den Ostim OSB'ye 13.60 tır\n0532 111 22 33");
  assert.equal(r1.length, 1);
  assert.equal(r1[0].cikisIl, "Kocaeli");
  assert.equal(r1[0].varisIl, "Ankara");

  const r2 = hamRotalariCikar("İzmir'e Ankara'dan kapalı tır\n0532 111 22 33");
  assert.equal(r2.length, 1);
  assert.equal(r2[0].cikisIl, "Ankara");
  assert.equal(r2[0].varisIl, "İzmir");
});

test("elemeSebebi: 3000 karakterden uzun yük listelerini çöpe atmaz", () => {
  const satirlar = Array.from({ length: 90 }, (_, i) => `ANKARA -> İSTANBUL TUZLA ${20 + (i % 5)} TON 13.60 TIR`).join("\n");
  const uzunListe = `GÜNCEL YÜK LİSTEMİZ\nİRT: 0532 123 45 67\n${satirlar}`;
  assert.ok(uzunListe.length > 3200);
  assert.equal(elemeSebebi(uzunListe, new Set(["Ankara", "İstanbul"])), null);
});
