import assert from "node:assert/strict";
import { test } from "node:test";
import { enYakinIl, yakinlikKademesi } from "@/lib/yakinlik";

test("telefon koordinatı doğru ile çevrilir", () => {
  assert.equal(enYakinIl(39.93, 32.85), "Ankara");
  assert.equal(enYakinIl(39.73, 32.37), "Ankara"); // Temelli
  assert.equal(enYakinIl(38.94, 33.54), "Ankara"); // Şereflikoçhisar
  assert.equal(enYakinIl(40.8, 29.43), "Kocaeli"); // Gebze
  assert.equal(enYakinIl(40.82, 29.3), "İstanbul"); // Tuzla
  assert.equal(enYakinIl(41.03, 28.67), "İstanbul"); // Esenyurt
  assert.equal(enYakinIl(40.8, 32.2), "Bolu"); // Gerede
  assert.equal(enYakinIl(52.52, 13.4), null); // Berlin
  assert.equal(enYakinIl(NaN, 32), null);
});

test("bulunulan il önce: uzak ilçesi de ilk bölümde", () => {
  assert.equal(yakinlikKademesi("Ankara", { nereden: "Ankara", cikisIl: "Ankara" }), 0);
  assert.equal(yakinlikKademesi("Ankara", { nereden: "Polatlı", cikisIl: "Ankara" }), 0);
  assert.equal(yakinlikKademesi("Ankara", { nereden: "Şereflikoçhisar", cikisIl: "Ankara" }), 0);
  assert.equal(yakinlikKademesi("İstanbul", { nereden: "Gebze", cikisIl: "Kocaeli" }), 1);
  assert.equal(yakinlikKademesi("Ankara", { nereden: "Gebze", cikisIl: "Kocaeli" }), 2);
  assert.equal(yakinlikKademesi("Ankara", { nereden: null, cikisIl: null }), 2);
});
