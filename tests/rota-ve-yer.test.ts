import { test } from "node:test";
import assert from "node:assert/strict";
import { ilBul, illeriBul } from "../lib/iller.ts";
import { acikYonBul, hamRotalariCikar, satirYonuSec } from "../lib/kaynaklar/onDedup.ts";
import {
  elemeSebebi,
  ortakBaglamSatirlari,
  rotaHashleri,
  satirlaraBol,
  yeniSatirlariSec,
} from "../lib/kaynaklar/onFiltre.ts";
import { batchRotaTekrariMi } from "../lib/kaynaklar/kaydet.ts";
import { parcaYukMu } from "../lib/kaynaklar/parcaYuk.ts";
import {
  hizSiniriHatasiMi,
  whatsappLinkleri,
  yukGrubuAdiMi,
} from "../lib/kaynaklar/whatsapp.ts";
import { katilimRedSebebi, yukBasligiMi } from "../lib/bolgeler.ts";
import { whatsappMesajUrl } from "../lib/whatsapp.ts";
import {
  cookieEditoruPlaywrightaCevir,
  fbDisBaglantiCoz,
  fbGonderiTazeMi,
  fbUyeSayisiCoz,
} from "../lib/kaynaklar/facebook.ts";

test("illeriBul: çok kelimeli OSB sonda olsa da metindeki geçiş sırasını korur", () => {
  assert.deepEqual(illeriBul("Gebze'den Ankara Ostim OSB'ye tır"), ["Kocaeli", "Ankara"]);
  assert.deepEqual(illeriBul("Başkent OSB'den İkitelli OSB'ye"), ["Ankara", "İstanbul"]);
  assert.deepEqual(illeriBul("Karadeniz Ereğli'den Bursa'ya"), ["Zonguldak", "Bursa"]);
});

test("ilBul: uzun kelimelerin içindeki alt dizgeleri yanlış il sanmaz", () => {
  assert.equal(ilBul("Aydınlıkevler"), "Ankara");
  assert.equal(ilBul("Tuzla Aydınlı"), "İstanbul");
  assert.equal(ilBul("aydınlatma malzemesi"), null);
  assert.equal(ilBul("Ferhatpaşa"), "İstanbul");
});

test("satirYonuSec ve acikYonBul: ters yazılmış Türkçe çıkış/varış yönünü düzeltir", () => {
  assert.deepEqual(satirYonuSec("İzmir'e Ankara'dan 13.60 tır", "İzmir", "Ankara"), {
    cikisIl: "Ankara",
    varisIl: "İzmir",
  });
  assert.deepEqual(acikYonBul("İzmir'e Ankara'dan 13.60 tır"), {
    cikisIl: "Ankara",
    varisIl: "İzmir",
  });
  assert.deepEqual(acikYonBul("Bursa iner Konya yükler 25 ton"), {
    cikisIl: "Konya",
    varisIl: "Bursa",
  });
  assert.deepEqual(acikYonBul("Gebze teslim Başkent OSB çıkışlı"), {
    cikisIl: "Ankara",
    varisIl: "Kocaeli",
  });
  assert.deepEqual(acikYonBul("Ankara'dan İzmir'e komple tır"), {
    cikisIl: "Ankara",
    varisIl: "İzmir",
  });
});

test("hamRotalariCikar: çok kelimeli ve ters yönlü satırlarda doğru çıkış→varış üretir", () => {
  const r1 = hamRotalariCikar("Gebze'den Ostim OSB'ye 13.60 tır\n0532 111 22 33");
  assert.equal(r1.length, 1);
  assert.equal(r1[0].cikisIl, "Kocaeli");
  assert.equal(r1[0].varisIl, "Ankara");

  const r2 = hamRotalariCikar("İzmir'e Ankara'dan kapalı tır\n0532 111 22 33");
  assert.equal(r2.length, 1);
  assert.equal(r2[0].cikisIl, "Ankara");
  assert.equal(r2[0].varisIl, "İzmir");
});

test("elemeSebebi: 3000 karakterden uzun yük listelerini çöpe atmaz", () => {
  const satirlar = Array.from({ length: 90 }, (_, i) => `ANKARA -> İSTANBUL TUZLA ${20 + (i % 5)} TON 13.60 TIR`).join("\n");
  const uzunListe = `GÜNCEL YÜK LİSTEMİZ\nİRT: 0532 123 45 67\n${satirlar}`;
  assert.ok(uzunListe.length > 3200);
  assert.equal(elemeSebebi(uzunListe, new Set(["Ankara", "İstanbul"])), null);
});

test("batchRotaTekrariMi: farklı telefonlu iki komisyoncunun aynı rota ilanını ezmez", () => {
  const kume = new Set<string>();
  assert.equal(batchRotaTekrariMi(kume, { telefon: "05321112233", cikisIl: "Ankara", varisIl: "İstanbul" }, 101), false);
  // Farklı komisyoncu, farklı mesaj, aynı güzergâh → kaydedilmeli
  assert.equal(batchRotaTekrariMi(kume, { telefon: "05449998877", cikisIl: "Ankara", varisIl: "İstanbul" }, 102), false);
  // Aynı komisyoncu aynı rota → tekrar
  assert.equal(batchRotaTekrariMi(kume, { telefon: "05321112233", cikisIl: "Ankara", varisIl: "İstanbul" }, 103), true);
  // Tek mesajda iki telefon aynı rota → tek kayıt
  assert.equal(batchRotaTekrariMi(kume, { telefon: "05337776655", cikisIl: "Ankara", varisIl: "İstanbul" }, 101), true);
});

test("yukGrubuAdiMi ve yukBasligiMi: garaj, koop, ambar, sevkiyat ve 43 il koridor gruplarını kabul eder", () => {
  assert.equal(yukGrubuAdiMi("Gebze Garaj"), true);
  assert.equal(yukGrubuAdiMi("İvedik Sevkiyat"), true);
  assert.equal(yukGrubuAdiMi("Kazan Taşıyıcılar Koop"), true);
  assert.equal(yukGrubuAdiMi("İç Anadolu Ambar"), true);
  assert.equal(yukGrubuAdiMi("Oto Tamir Garajı"), false);
  assert.equal(yukGrubuAdiMi("Bizim Aile Grubu"), false);

  assert.equal(katilimRedSebebi("Konya Ankara Nakliye"), null);
  assert.equal(yukBasligiMi("Konya Ankara Nakliye"), true);
  assert.equal(yukBasligiMi("Bursa Garaj Yük"), true);
  assert.equal(yukBasligiMi("İzmir Manisa Sevkiyat"), true);
  assert.equal(yukBasligiMi("Adana Mersin Koop"), true);
  assert.ok(katilimRedSebebi("Diyarbakır Yük Grubu") !== null);
});

test("whatsappMesajUrl: tel:+905... ve 05... bağlantılarını geçerli wa.me URL'sine çevirir", () => {
  assert.equal(
    whatsappMesajUrl("tel:+905321112233", "Merhaba"),
    "https://wa.me/905321112233?text=Merhaba"
  );
  assert.equal(
    whatsappMesajUrl("tel:05321112233", "Merhaba"),
    "https://wa.me/905321112233?text=Merhaba"
  );
});

test("cookieEditoruPlaywrightaCevir: Cookie-Editor JSON dizisini Playwright oturumuna çevirir", () => {
  const ornekJson = JSON.stringify([
    { name: "c_user", value: "100099887766", domain: ".facebook.com", path: "/", sameSite: "no_restriction", secure: false },
    { name: "xs", value: "abc123xyz", domain: ".facebook.com", path: "/", sameSite: "lax", httpOnly: true, expirationDate: 1893456000.5 },
    { name: "yabanci", value: "1", domain: ".google.com", path: "/" },
  ]);
  const sonuc = cookieEditoruPlaywrightaCevir(ornekJson);
  assert.equal(sonuc.kullaniciId, "100099887766");
  assert.equal(sonuc.cerezSayisi, 2);
  assert.equal(sonuc.storageState.cookies[0].sameSite, "None");
  assert.equal(sonuc.storageState.cookies[0].secure, true);
  assert.equal(sonuc.storageState.cookies[1].sameSite, "Lax");
  assert.equal(sonuc.storageState.cookies[1].expires, 1893456000);

  assert.throws(() => cookieEditoruPlaywrightaCevir(JSON.stringify([{ name: "datr", value: "x", domain: ".facebook.com" }])));
  // Ana hesap veya i_user (ek profil) kesinlikle reddedilir
  assert.throws(() =>
    cookieEditoruPlaywrightaCevir(
      JSON.stringify([
        { name: "c_user", value: "100003068602627", domain: ".facebook.com" },
        { name: "xs", value: "abc", domain: ".facebook.com" },
      ])
    )
  );
  assert.throws(() =>
    cookieEditoruPlaywrightaCevir(
      JSON.stringify([
        { name: "c_user", value: "100099887766", domain: ".facebook.com" },
        { name: "i_user", value: "100082329135632", domain: ".facebook.com" },
        { name: "xs", value: "abc", domain: ".facebook.com" },
      ])
    )
  );
});

test("fbUyeSayisiCoz: Türkçe ve İngilizce Facebook grup üye sayılarını doğru çözümler", () => {
  assert.equal(fbUyeSayisiCoz("Herkese Açık grup · 42,5 B üye"), 42500);
  assert.equal(fbUyeSayisiCoz("Özel grup · 18B üye"), 18000);
  assert.equal(fbUyeSayisiCoz("1,2 Mn üye"), 1200000);
  assert.equal(fbUyeSayisiCoz("3.450 üye"), 3450);
  assert.equal(fbUyeSayisiCoz("Public group · 12.4K members"), 12400);
});

test("fbGonderiTazeMi: son 2 saatlik sıcak ilanları eski gönderilerden ayırt eder", () => {
  assert.equal(fbGonderiTazeMi("Ahmet Nakliyat · 14 dk · Ankara Gebze"), true);
  assert.equal(fbGonderiTazeMi("Mehmet Lojistik · Az önce ·"), true);
  assert.equal(fbGonderiTazeMi("Ali Yılmaz · 1 saat ·"), true);
  assert.equal(fbGonderiTazeMi("Veli Kargo · 5 saat ·"), false);
  assert.equal(fbGonderiTazeMi("Hasan Tır · Dün 14:20 ·"), false);
  assert.equal(fbGonderiTazeMi("Osman Nakliye · 3 gün ·"), false);
});

test("fbDisBaglantiCoz: Facebook l.php yönlendirmeli WhatsApp ve Telegram grup linklerini çözer", () => {
  assert.equal(
    fbDisBaglantiCoz(
      "https://l.facebook.com/l.php?u=https%3A%2F%2Fchat.whatsapp.com%2FBW9NmtsjshxE0Cq5xTqZ7V%3Ffbclid%3DIwAR123&h=AT0xyz"
    ),
    "https://chat.whatsapp.com/BW9NmtsjshxE0Cq5xTqZ7V"
  );
  assert.equal(
    fbDisBaglantiCoz("https://www.whatsapp.com/channel/0029VaAbCdEfGh1234"),
    "https://www.whatsapp.com/channel/0029VaAbCdEfGh1234"
  );
  assert.equal(fbDisBaglantiCoz("https://www.facebook.com/groups/12345"), null);
});

test("satirlaraBol: ▶️, 👉 ve kısa pipe (|) önündeki Bolu/Gebze şehirlerini silmez", () => {
  const s1 = satirlaraBol("GEBZE ▶️ ANKARA 13.60 TIR\n0532 111 22 33");
  assert.ok(s1[0].includes("GEBZE") && s1[0].includes("ANKARA"));

  const s2 = satirlaraBol("BOLU 👉 İSTANBUL TUZLA TIR\n0532 111 22 33");
  assert.ok(s2[0].includes("BOLU") && s2[0].includes("İSTANBUL"));

  const s3 = satirlaraBol("BOLU | ANKARA 13.60 TIR");
  assert.equal(s3.length, 1);
  assert.ok(s3[0].includes("BOLU") && s3[0].includes("ANKARA"));

  const r = hamRotalariCikar("BOLU ▶️ İSTANBUL TUZLA 13.60 TIR\n0532 111 22 33");
  assert.equal(r.length, 1);
  assert.equal(r[0].cikisIl, "Bolu");
  assert.equal(r[0].varisIl, "İstanbul");
});

test("rotaHashleri ve yeniSatirlariSec: farklı telefonlu komisyoncuları ve farklı ortak çıkış illerini birbirine karıştırmaz", () => {
  const m1 = "ANKARA - İSTANBUL 13.60 TIR\n0532 111 22 33";
  const m2 = "ANKARA - İSTANBUL 13.60 TIR\n0544 999 88 77";
  const bilinen = new Set(rotaHashleri(m1));
  const secimFarkliTel = yeniSatirlariSec(m2, bilinen);
  assert.equal(secimFarkliTel.atlanan, 0);
  assert.ok(secimFarkliTel.metin.includes("ANKARA - İSTANBUL"));

  // Aynı komisyoncu tekrar atınca yakalanır
  const secimAyniTel = yeniSatirlariSec(m1, bilinen);
  assert.equal(secimAyniTel.atlanan, 1);
  assert.equal(secimAyniTel.metin, "");

  // Farklı ortak çıkış başlığı altındaki aynı varış satırı yutulmaz
  const ankaraCikis = "ANKARA YÜKLEMELİ:\nBURSA 13.60 TIR\n0532 111 22 33";
  const konyaCikis = "KONYA YÜKLEMELİ:\nBURSA 13.60 TIR\n0532 111 22 33";
  const bilinenCikis = new Set(rotaHashleri(ankaraCikis));
  const secimKonya = yeniSatirlariSec(konyaCikis, bilinenCikis);
  assert.equal(secimKonya.atlanan, 0);
  assert.ok(secimKonya.metin.includes("BURSA 13.60 TIR"));
});

test("ortakBaglamSatirlari: uzun başlıklarda en alttaki telefonu kesmez", () => {
  const ustBasliklar = Array.from({ length: 12 }, (_, i) => `GÜNCEL SEVKİYAT DUYURU SATIRI ${i + 1}`).join("\n");
  const metin = `${ustBasliklar}\nANKARA -> BURSA 13.60 TIR\nİRTİBAT: 0532 444 55 66`;
  const baglam = ortakBaglamSatirlari(metin);
  assert.ok(baglam.some((s) => s.replace(/\D/g, "").includes("5324445566")));
});

test("parcaYukMu: 24.500 kg tam tır yükünü 500 kg parça yük sanmaz", () => {
  assert.equal(
    parcaYukMu(
      { yukTipi: "Paletli malzeme", tonaj: null, nereden: "Ankara", nereye: "Bursa" },
      "Ankara -> Bursa 13.60 tır 24.500 kg komple yük\n0532 111 22 33"
    ),
    false
  );
  assert.equal(
    parcaYukMu(
      { yukTipi: null, tonaj: null, nereden: "Ankara", nereye: "Bursa" },
      "Ankara -> Bursa 1.250 kg ufak malzeme\n0532 111 22 33"
    ),
    true
  );
});

test("illeriBul: Çarşamba/Perşembe gün adlarını ve İstanbul Ömerli'yi koridor dışı il sanmaz", () => {
  assert.deepEqual(illeriBul("Çarşamba sabah yüklemeli Ankara -> Bursa 13.60 tır"), ["Ankara", "Bursa"]);
  assert.deepEqual(illeriBul("Perşembe yükleme Konya -> İzmir kapalı tır"), ["Konya", "İzmir"]);
  assert.deepEqual(illeriBul("İstanbul Ömerli -> Gebze 13.60 tır"), ["İstanbul", "Kocaeli"]);
  assert.deepEqual(illeriBul("Samsun Çarşamba -> Ankara tır"), ["Samsun", "Ankara"]);
});

test("hizSiniriHatasiMi ve whatsappLinkleri: dolu grup hatasını hız sınırı sanmaz ve kırpık linkleri atlar", () => {
  assert.equal(hizSiniriHatasiMi("rate-overlimit"), true);
  assert.equal(hizSiniriHatasiMi("HTTP 429 Too Many Requests"), true);
  assert.equal(hizSiniriHatasiMi("resource-limit"), false);
  assert.equal(hizSiniriHatasiMi("participant-limit"), false);

  const linkler = whatsappLinkleri(
    "Grup: https://chat.whatsapp.com/invite/BW9NmtsjshxE0Cq5xTqZ7V ve kırpık https://whatsapp.com/channel/0029VaAbCdEfGh12…"
  );
  assert.deepEqual(linkler, [{ tip: "grup", kod: "BW9NmtsjshxE0Cq5xTqZ7V" }]);
});

test("fbGonderiTazeMi ve cookieEditoruPlaywrightaCevir: Şimdi kelimesini tanır, 13.60 m ölçüsüne aldanmaz ve domain'i noktalı yapar", () => {
  assert.equal(fbGonderiTazeMi("Ali Nakliyat · Şimdi ·"), true);
  assert.equal(fbGonderiTazeMi("Ankara Bursa 13.60 m tenteli tır"), false);

  const sonuc = cookieEditoruPlaywrightaCevir(
    JSON.stringify([
      { name: "c_user", value: "100099887766", domain: "facebook.com" },
      { name: "xs", value: "gizli_xs", domain: "facebook.com" },
    ])
  );
  assert.equal(sonuc.storageState.cookies[0].domain, ".facebook.com");

  // Çoklu c_user içinde korunan şahsi hesap gizlenmişse reddeder
  assert.throws(() =>
    cookieEditoruPlaywrightaCevir(
      JSON.stringify([
        { name: "c_user", value: "100099887766", domain: ".facebook.com" },
        { name: "c_user", value: "100003068602627", domain: ".facebook.com" },
        { name: "xs", value: "abc", domain: ".facebook.com" },
      ])
    )
  );
});
