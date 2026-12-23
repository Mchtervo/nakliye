import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SEYREK_PASIF_ESIK,
  icerikKarari,
  seyrekSayaciArtir,
  seyrekSonHata,
} from "@/lib/kaynaklar/katilimIcerik";
import { yukBasligiMi } from "@/lib/bolgeler";

const ilan = "Ankara Sincan dan İstanbul Tuzla 13.60 tır 25 ton 0532 111 22 33";
const sohbet = "günaydın arkadaşlar hayırlı işler";

test("icerikKarari: 0 metin katılmadan önce 'gizli', katıldıktan sonra 'seyrek'", () => {
  assert.equal(icerikKarari([]).karar, "gizli");
  assert.equal(icerikKarari(["", "  "]).karar, "gizli");
  assert.equal(icerikKarari([], true).karar, "seyrek");
});

test("icerikKarari: 1–9 metin seyrek (artık katılım hakkı harcamaz)", () => {
  assert.equal(icerikKarari([ilan]).karar, "seyrek");
  assert.equal(icerikKarari(Array(9).fill(ilan)).karar, "seyrek");
});

test("icerikKarari: ≥10 metin → sinyale göre uygun / dusuk", () => {
  assert.equal(icerikKarari(Array(10).fill(ilan)).karar, "uygun");
  assert.equal(icerikKarari(Array(10).fill(sohbet)).karar, "dusuk");
});

test("seyrek sayacı sonHata'dan okunur, eşikte PASIF", () => {
  assert.equal(seyrekSayaciArtir(null), 1);
  assert.equal(seyrekSayaciArtir("İçerik kontrolü başarısız: x"), 1);
  const h1 = seyrekSonHata(1, 3);
  assert.equal(seyrekSayaciArtir(h1), 2);
  assert.equal(seyrekSayaciArtir(seyrekSonHata(2, 0)), SEYREK_PASIF_ESIK);
});

test("yukBasligiMi: YUKA / yukarı / yüksek / tiraj yük terimi değil, gerçek ekler korunur", () => {
  assert.equal(yukBasligiMi("YUKA ISTANBUL Wholesale Store"), false);
  assert.equal(yukBasligiMi("Yukarı Mahalle Dayanışma"), false);
  assert.equal(yukBasligiMi("Yukimitsu Usaka"), false);
  assert.equal(yukBasligiMi("Yukitaite ^"), false);
  assert.equal(yukBasligiMi("Yüksek Lisans Grubu"), false);
  assert.equal(yukBasligiMi("Tiraj Haber"), false);
  assert.equal(yukBasligiMi("İzmir/Ankara/istanbul Yük"), true);
  assert.equal(yukBasligiMi("Ankara Yükleri"), true);
  assert.equal(yukBasligiMi("Gebze yükleme noktası"), true);
  assert.equal(yukBasligiMi("Konya yükü var"), true);
  assert.equal(yukBasligiMi("Tırcılar Platformu"), true);
  assert.equal(yukBasligiMi("Ankara Tır Grubu"), true);
  assert.equal(yukBasligiMi("Bursa Tırlar"), true);
});
