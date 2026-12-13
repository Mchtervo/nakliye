import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cikistaPasifYap,
  DAVET_SAHIP_SURE_MS,
  davetSahiplikNotu,
  davetSahiplikTaze,
  digerHatUyeNotu,
  digerHatUyeNotuJid,
  hatKaydirmaMs,
} from "../lib/kaynaklar/waSahiplik.ts";

test("taze sahiplenme işareti başka hatta atlanır, bayatı yeniden seçilir", () => {
  const t = 1_765_000_000_000;
  const not = davetSahiplikNotu("2", t);
  assert.equal(davetSahiplikTaze(not, t + 60_000), true);
  assert.equal(davetSahiplikTaze(not, t + DAVET_SAHIP_SURE_MS + 1), false);
});

test("sıradan notlar sahiplenme sayılmaz", () => {
  assert.equal(davetSahiplikTaze(null), false);
  assert.equal(davetSahiplikTaze("Sırada — numara günde en fazla 8 gruba kendi girer"), false);
  assert.equal(davetSahiplikTaze("Sırada — elle eklendi (öncelikli)"), false);
});

test("ana hat işareti boş hat adıyla da çalışır", () => {
  const t = Date.now();
  assert.match(davetSahiplikNotu("", t), /hat 1\)/);
  assert.equal(davetSahiplikTaze(davetSahiplikNotu("", t), t), true);
});

test("diğer hat üye notu jid'i saklar ve geri okunur", () => {
  const not = digerHatUyeNotu("120363000000000000@g.us");
  assert.equal(digerHatUyeNotuJid(not), "120363000000000000@g.us");
  assert.equal(digerHatUyeNotuJid("Diğer okuyucu numara üye (geri açılabilir)"), null);
  assert.equal(digerHatUyeNotuJid("Girildi"), null);
});

test("başka hat hâlâ üyeyse çıkışta kayıt PASIF yapılmaz", () => {
  const diger = new Set(["a@g.us"]);
  assert.equal(cikistaPasifYap("a@g.us", diger), false);
  assert.equal(cikistaPasifYap("b@g.us", diger), true);
  assert.equal(cikistaPasifYap("k@newsletter", diger), true);
});

test("zamanlayıcı kaydırma hat başına", () => {
  assert.equal(hatKaydirmaMs(""), 0);
  assert.equal(hatKaydirmaMs("1"), 0);
  assert.equal(hatKaydirmaMs("2"), 7 * 60_000);
  assert.equal(hatKaydirmaMs("3"), 14 * 60_000);
  assert.equal(hatKaydirmaMs("x"), 0);
});
