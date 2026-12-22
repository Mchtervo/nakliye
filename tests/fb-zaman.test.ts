import { test } from "node:test";
import assert from "node:assert/strict";
import { fbAdaylariAyir, fbHikayeleriTopla, fbKartZamani } from "../lib/kaynaklar/fbZaman.ts";
import { gorulmeGecerliMi } from "../lib/kaynaklar/facebook.ts";

const hikaye = (id: string, sn: number, text: string, ek: object = {}) =>
  JSON.stringify({ data: { node: { post_id: id, comet_sections: { content: { story: { message: { text }, ...ek } }, ust: { story: { creation_time: sn } } } } } });

test("FB saati: yanıttan paylaşım anı okunur, bozuk satır atlanır", () => {
  const h = fbHikayeleriTopla([hikaye("1", 1000, "ANKARA > İSTANBUL 13.60 TIR"), '{"creation_time": 5, yarım'].join("\n"));
  assert.equal(h.length, 1);
  assert.equal(fbKartZamani(h, "🚛 ANKARA > İSTANBUL 13.60 TIR"), 1_000_000);
  assert.equal(fbKartZamani(h, "KONYA > İZMİR TENTELİ TIR"), null);
});

test("FB saati: aynı başlıklı iki liste karışmaz; aynı metin iki kezse yenisi", () => {
  const bas = "EREN NAKLİYAT GÜNCEL YÜK İLANLARI ACİL ARAÇ ARANIYOR HEMEN ";
  const h = fbHikayeleriTopla([hikaye("1", 9000, `${bas} GEBZE ANKARA`), hikaye("2", 1000, `${bas} KONYA BURSA`), hikaye("3", 2000, `${bas} KONYA BURSA`)].join("\n"));
  assert.equal(fbKartZamani(h, `${bas} KONYA BURSA`), 2_000_000);
});

test("FB saati: yazısız fotoğraflı ilan görselinden bulunur; iç (paylaşılan) gönderinin eski saati alınmaz", () => {
  const h = fbHikayeleriTopla(hikaye("1", 5000, "", { creation_time: 10, photo: { uri: "https://scontent.fbcdn.net/v/abc_n.jpg?x=1" } }));
  assert.equal(fbKartZamani(h, "", ["https://scontent.fbcdn.net/v/s600/abc_n.jpg?y=2"]), 5_000_000);
});

test("FB aday: eski gönderi girmez, belirsiz sonraki tura kalır; okuma bozuksa eski davranış", () => {
  const taze = { ad: "t", zamanMs: 1, tazeMi: true, bayatMi: false };
  const eski = { ad: "e", zamanMs: 1, tazeMi: false, bayatMi: true };
  const yok = { ad: "y", zamanMs: null, tazeMi: false, bayatMi: false };
  const r = fbAdaylariAyir([taze, eski, yok], [taze, eski, yok], true);
  assert.deepEqual([r.aday, r.belirsiz], [[taze], [yok]]);
  assert.deepEqual(fbAdaylariAyir([yok, yok], [yok], false).aday, [yok]);
  assert.deepEqual(fbAdaylariAyir([yok, yok], [yok], true).aday, []);
});

test("FB görülen: gerçek saat biliniyorsa yalnız sonradan paylaşılan yenidir", () => {
  assert.equal(gorulmeGecerliMi(1000, true, 9e9, 900), true);
  assert.equal(gorulmeGecerliMi(1000, true, 2000, 1500), false);
});
