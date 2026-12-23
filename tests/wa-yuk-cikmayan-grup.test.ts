import assert from "node:assert/strict";
import { test } from "node:test";
import { girilmeyecekGrupAdiMi, girisZamanlariBirlestir, yukCikmayanGrupMu } from "@/lib/kaynaklar/whatsapp";

test("yük çıkmayan gruptan çıkılır: sessiz kopya da, konuşup yük vermeyen de", () => {
  assert.ok(yukCikmayanGrupMu({ uyeGun: 5, mesaj7: 0, yuk7: 0, toplamIlan: 0 }));
  assert.ok(yukCikmayanGrupMu({ uyeGun: 7, mesaj7: 5, yuk7: 0, toplamIlan: 0 }));
  assert.ok(yukCikmayanGrupMu({ uyeGun: 7, mesaj7: 29, yuk7: 1, toplamIlan: 1 }));
});

test("yeni girilen, az ama yük veren ve geçmişi iyi grup kalır", () => {
  // 21.12 patron: "yanlış gruplardan çıktın"
  assert.equal(yukCikmayanGrupMu({ uyeGun: 4, mesaj7: 0, yuk7: 0, toplamIlan: 0 }), null);
  assert.equal(yukCikmayanGrupMu({ uyeGun: 1, mesaj7: 40, yuk7: 0, toplamIlan: 0 }), null);
  assert.equal(yukCikmayanGrupMu({ uyeGun: 10, mesaj7: 3, yuk7: 1, toplamIlan: 1 }), null);
  assert.equal(yukCikmayanGrupMu({ uyeGun: 10, mesaj7: 200, yuk7: 2, toplamIlan: 2 }), null);
  assert.equal(yukCikmayanGrupMu({ uyeGun: 10, mesaj7: 0, yuk7: 0, toplamIlan: 83 }), null);
  assert.ok(yukCikmayanGrupMu({ uyeGun: 14, mesaj7: 0, yuk7: 0, toplamIlan: 83 }));
});

test("gruba giriş günü: yenisi bugünden başlar, eskisi değişmez, çıkılan silinir", () => {
  assert.deepEqual(girisZamanlariBirlestir({ a: 1, b: 2 }, ["a", "c"], 9), { a: 1, c: 9 });
});

test("telefonsuz link sitesi grubuna girilmez, gerçek yük grubuna girilir", () => {
  assert.ok(girilmeyecekGrupAdiMi("Kamyoon Ankara Yük İlanları 3"));
  for (const ad of ["Ankara Net Nakliyat", "Mars Lojistik Tedarik Zinciri Kanalı", "KYR TAŞIMACILIK SEVKİYAT 2"]) {
    assert.equal(girilmeyecekGrupAdiMi(ad), null, ad);
  }
});
