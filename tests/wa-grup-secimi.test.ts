import assert from "node:assert/strict";
import { test } from "node:test";
import { girilmeyecekGrupAdiMi, grupSerisi, yukAciklamasiMi, yukGrubuAdiMi } from "@/lib/kaynaklar/whatsapp";

test("alakasız gruplara girilmez", () => {
  for (const ad of ["İSTANBUL İŞ İLANLARI", "🛑 DIŞ NÖBET HASTA BAKICI İSTANBUL 🛑", "🇹🇷 MAK ARAZİ&EMLAK YATIRIM 🇹🇷", "AYDIN E-FATURA HİZMETLERİ"]) {
    assert.ok(girilmeyecekGrupAdiMi(ad), ad);
  }
});

test("gerçek yük grupları etkilenmez", () => {
  for (const ad of ["ANKARA NET NAKLİYAT", "💧 GEBZE NAKLİYECİLER SİTESİ", "Yük Var: Nakliye İş İlanları", "13.60 YÜK BORSASI 🇹🇷 (GÜNCEL)", "Sağıroğlu Nakliyat", "KAPTAN YÜK VAR!"]) {
    assert.equal(girilmeyecekGrupAdiMi(ad), null, ad);
    assert.ok(yukGrubuAdiMi(ad), ad);
  }
});

test("aynı firmanın numaralı grupları tek seri", () => {
  assert.equal(grupSerisi("KYR TAŞIMACILIK SEVKİYAT 7"), grupSerisi("KYR TAŞIMACILIK  SEVKİYAT 1"));
  assert.equal(grupSerisi("BALPINAR LOJİSTİK 2"), grupSerisi("BALPINAR LOJİSTİK 10"));
  assert.notEqual(grupSerisi("Ankara Nakliye 1"), grupSerisi("Gebze Nakliye 1"));
});

test("açıklamada tek araç kelimesi yük grubu saymaz", () => {
  assert.equal(yukAciklamasiMi("Yatırım aracı arayanlar için güncel fırsatlar"), false);
  assert.equal(yukAciklamasiMi("Tır ve kamyon şoförleri için yük paylaşım"), true);
});
