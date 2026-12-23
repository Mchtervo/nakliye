import test from "node:test";
import assert from "node:assert/strict";
import { cikisIlleri, donusBasligi, donuseUyarMi } from "../lib/donus.ts";
import { hatYonleri } from "../lib/konum.ts";
import { koridorKaydaAlinirMi, ucundaKoridorDisiIlVarMi } from "../lib/koridor.ts";
import { hepsiKoridorDisiMi, seferCikisiVarMi } from "../lib/kaynaklar/koridorOnEleme.ts";
import { noktaIlleri, yakinCevredeMi, yakinlikKademesi, yerNoktasi } from "../lib/yakinlik.ts";

const tosya = yerNoktasi("Tosya")!;
const koridor = new Set(["Ankara", "Çankırı", "Çorum", "Bolu", "Kocaeli", "İstanbul", "Bursa"]);

test("Karabük → Tosya: çevre Tosya'dan ölçülür, Kastamonu merkezinden değil", () => {
  assert.equal(tosya.il, "Kastamonu");
  assert.deepEqual(new Set(noktaIlleri(tosya)), new Set(["Kastamonu", "Çankırı", "Çorum"]));
  assert.deepEqual(new Set(cikisIlleri(tosya)), new Set(["Kastamonu", "Çankırı", "Çorum"]));
  assert.equal(yakinCevredeMi(tosya, { nereden: "Ilgaz", cikisIl: "Çankırı" }), true);
  assert.equal(yakinCevredeMi(tosya, { nereden: "Osmancık", cikisIl: "Çorum" }), true);
  assert.equal(yakinCevredeMi(tosya, { nereden: "Çorum", cikisIl: "Çorum" }), false);
  assert.equal(yakinCevredeMi(tosya, { nereden: "Ankara", cikisIl: "Ankara" }), false);
  assert.equal(donuseUyarMi(tosya, { nereden: "Kastamonu", cikisIl: "Kastamonu" }), true);
  assert.equal(yakinlikKademesi(tosya, { nereden: "Tosya", cikisIl: "Kastamonu" }), 0);
  assert.equal(yakinlikKademesi(tosya, { nereden: "İskilip", cikisIl: "Çorum" }), 1);
  assert.equal(yakinlikKademesi(tosya, { nereden: "Ankara", cikisIl: "Ankara" }), 2);
});

test("il merkezine seferde eski çevre korunur (İstanbul → Kocaeli)", () => {
  const ist = yerNoktasi("İstanbul")!;
  assert.ok(cikisIlleri(ist).includes("Kocaeli"));
  assert.equal(donuseUyarMi(ist, { nereden: "Gebze", cikisIl: "Kocaeli" }), true);
  assert.equal(donuseUyarMi(ist, { nereden: "Ankara", cikisIl: "Ankara" }), false);
});

test("koridor dışı boşaltma ili yalnız çıkış olarak kabul edilir", () => {
  const ek = ["Kastamonu"];
  assert.equal(koridorKaydaAlinirMi(koridor, "Kastamonu", "Ankara", ek), true);
  assert.equal(koridorKaydaAlinirMi(koridor, "Ankara", "Kastamonu", ek), false);
  assert.equal(koridorKaydaAlinirMi(koridor, "Kastamonu", "Samsun", ek), false);
  assert.equal(koridorKaydaAlinirMi(koridor, "Kastamonu", "Ankara"), false);
  assert.equal(ucundaKoridorDisiIlVarMi(koridor, "Kastamonu Tosya", "Ankara", ek), false);
  assert.equal(ucundaKoridorDisiIlVarMi(koridor, "Ankara", "Kastamonu", ek), true);
});

test("ön eleme: sefer çevresinden çıkan rota kapanmaz, oraya giden kapanır", () => {
  const ek = ["Kastamonu"];
  assert.equal(hepsiKoridorDisiMi("KASTAMONU -> ANKARA 13.60 TIR\n0532 111 22 33", koridor, ek), false);
  assert.equal(hepsiKoridorDisiMi("KASTAMONU -> ANKARA 13.60 TIR\n0532 111 22 33", koridor), true);
  assert.equal(hepsiKoridorDisiMi("ANKARA -> KASTAMONU 13.60 TIR\n0532 111 22 33", koridor, ek), true);
  assert.equal(seferCikisiVarMi("KASTAMONU -> ANKARA TIR", koridor, ek), true);
  assert.equal(seferCikisiVarMi("KASTAMONU TOSYA'DAN\nANKARA", koridor, ek), true);
  assert.equal(seferCikisiVarMi("ANKARA -> KASTAMONU TIR", koridor, ek), false);
  assert.equal(seferCikisiVarMi("KASTAMONU MERKEZ BOŞALTIR", koridor, ek), false);
});

test("hat dışındaki boşaltmada yön kısıtı yok, hatta aynı", () => {
  assert.deepEqual(hatYonleri("Kastamonu"), []);
  assert.ok(hatYonleri("Ankara").includes("İstanbul"));
  assert.ok(!hatYonleri("Ankara").includes("Ankara"));
});

test("bildirim başlığı boşaltma yerini söyler", () => {
  assert.equal(donusBasligi("Tosya", { nereden: "Tosya", cikisIl: "Kastamonu" }), "Tosya'da yük bulundu");
  assert.match(donusBasligi("Tosya", { nereden: "Ilgaz", cikisIl: "Çankırı" }), /^Tosya yakını \(\d+ km\): Ilgaz'da yük$/);
  assert.equal(donusBasligi("Düzce", { nereden: "Düzce", cikisIl: "Düzce" }), "Düzce'de yük bulundu");
});
