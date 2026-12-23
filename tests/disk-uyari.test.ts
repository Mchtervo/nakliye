import test from "node:test";
import assert from "node:assert/strict";
import { diskBasamagi, diskDurumOku, diskUyarisiGonderilsinMi as gonder } from "../lib/diskUyari.ts";

const S = 3_600_000;

test("basamak: eşik altı 0, sonra 80/85/90/95", () => {
  assert.deepEqual([79, 80, 84, 85, 93, 99].map((y) => diskBasamagi(y, 80)), [0, 80, 80, 85, 90, 95]);
  assert.equal(diskBasamagi(87, 88), 0);
});

test("aynı basamakta saatlik tekrar yok, günde bir hatırlatır", () => {
  const o = { basamak: 80, an: 0 };
  assert.equal(gonder(80, null, 0), true);
  assert.equal(gonder(80, o, S), false);
  assert.equal(gonder(80, o, 23 * S), false);
  assert.equal(gonder(80, o, 24 * S), true);
});

test("kötüleşince hemen, %90 üstünde 6 saatte bir; düşünce susar", () => {
  const o = { basamak: 80, an: 0 };
  assert.equal(gonder(85, o, S), true);
  assert.equal(gonder(90, { basamak: 90, an: 0 }, S), false);
  assert.equal(gonder(90, { basamak: 90, an: 0 }, 6 * S), true);
  assert.equal(gonder(80, { basamak: 85, an: 0 }, S), false);
  assert.equal(gonder(0, o, 99 * S), false);
});

test("bozuk kayıt yok sayılır", () => {
  assert.equal(diskDurumOku(null), null);
  assert.equal(diskDurumOku("x"), null);
  assert.equal(diskDurumOku("null"), null);
  assert.deepEqual(diskDurumOku('{"basamak":80,"an":5}'), { basamak: 80, an: 5 });
});
