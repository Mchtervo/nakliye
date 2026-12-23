import test from "node:test";
import assert from "node:assert/strict";
import { illeriBul, sadelestir } from "../lib/iller.ts";

test("dönen liste değiştirilse de sonraki sorgu bozulmaz", () => {
  const ilk = illeriBul("Ankara Gebze 24 ton tır");
  assert.deepEqual(ilk, ["Ankara", "Kocaeli"]);
  ilk.length = 0;
  assert.deepEqual(illeriBul("Ankara Gebze 24 ton tır"), ["Ankara", "Kocaeli"]);
});

test("yalnız il adı seçeneği ayrı hatırlanır", () => {
  assert.deepEqual(illeriBul("Gebze Bolu"), ["Kocaeli", "Bolu"]);
  assert.deepEqual(illeriBul("Gebze Bolu", { sadeceIlAdi: true }), ["Bolu"]);
  assert.deepEqual(illeriBul("Gebze Bolu"), ["Kocaeli", "Bolu"]);
});

test("çok kelimeli yer ve bitişik yazım tekrar sorulunca da bulunur", () => {
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(illeriBul("Kdz Ereğliden Ankaraya"), ["Zonguldak", "Ankara"]);
    assert.deepEqual(illeriBul("ankaraistanbul"), ["Ankara", "İstanbul"]);
    assert.equal(sadelestir("Çerkezköy’den"), "cerkezkoyden");
  }
});

test("300 farklı uzun ilan 5 saniyeden kısa sürede okunur (eskiden sayfa 20 sn bekliyordu)", () => {
  const bas = performance.now();
  for (let i = 0; i < 300; i++) for (let s = 0; s < 10; s++) illeriBul(`Gebze Dilovası - Ankara Ostim osb ${i} ${s} ton kapalı tır yükleme hazır`);
  assert.ok(performance.now() - bas < 5000);
});
