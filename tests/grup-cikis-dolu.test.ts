import assert from "node:assert/strict";
import { test } from "node:test";
import { otomatikCikilirMi } from "@/lib/kaynaklar/grupTemizlik";
import { doluGrupNotu, doluTekrarDenensinMi } from "@/lib/kaynaklar/whatsapp";
import { yakinCevredeMi } from "@/lib/yakinlik";

test("dolu yük grubu 12 saat sonra yeniden denenir", () => {
  const simdi = new Date("2026-12-23T12:00:00Z");
  const not = doluGrupNotu(simdi);
  const g = { ad: "ANKARA NET NAKLİYAT", oncelik: 0, sonHata: not };
  assert.equal(doluTekrarDenensinMi(g, simdi.getTime() + 60 * 60 * 1000), false);
  assert.equal(doluTekrarDenensinMi(g, simdi.getTime() + 13 * 60 * 60 * 1000), true);
  // Eski kayıtta tarih yok: hemen denenir
  assert.equal(doluTekrarDenensinMi({ ...g, sonHata: "Grup dolu (1024 üye) — girilmedi" }), true);
  assert.equal(doluTekrarDenensinMi({ ...g, sonHata: "Girildi" }), false);
});

test("alakasız dolu grup yeniden denenmez", () => {
  const sonHata = "Grup dolu (1024 üye) — girilmedi";
  for (const ad of ["🛑 DIŞ NÖBET HEMŞİRE İSTANBUL 🛑", "KAMYONET PARÇA YÜK", "SADECE FRİGO TÜRKİYE❄️"]) {
    assert.equal(doluTekrarDenensinMi({ ad, oncelik: 0, sonHata }), false, ad);
  }
});

test("Telegram: konu dışı ve yük getirmeyen gruptan sormadan çıkılır, verimli grup korunur", () => {
  const a = { sebep: "5 gün mesaj var", ilanSayisi: 0, mesajSayisi: 15 };
  assert.equal(otomatikCikilirMi({ ...a, sebep: "konu dışı / nakliye değil" }, 50), true);
  assert.equal(otomatikCikilirMi(a, 0), true);
  assert.equal(otomatikCikilirMi({ ...a, mesajSayisi: 0 }, 0), true);
  assert.equal(otomatikCikilirMi({ ...a, mesajSayisi: 3 }, 0), false);
  assert.equal(otomatikCikilirMi(a, 214), false);
  assert.equal(otomatikCikilirMi({ ...a, ilanSayisi: 4 }, 4), false);
});

test("araç Ankara'dayken yalnız Ankara çıkışı bildirilir", () => {
  assert.equal(yakinCevredeMi("Ankara", { nereden: "Ankara", cikisIl: "Ankara" }), true);
  assert.equal(yakinCevredeMi("Ankara", { nereden: "Bolu", cikisIl: "Bolu" }), false);
  assert.equal(yakinCevredeMi("Ankara", { nereden: "İstanbul", cikisIl: "İstanbul" }), false);
});
