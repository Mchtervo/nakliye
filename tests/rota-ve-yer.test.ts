import { test } from "node:test";
import assert from "node:assert/strict";
import { ilBul, illeriBul } from "../lib/iller.ts";
import { acikYonBul, hamRotalariCikar, irtibatTelefonuBul, satirYonuSec, telefonlariCikar } from "../lib/kaynaklar/onDedup.ts";
import {
  bosAracYukAriyorMu,
  cokluYuklemeBasligiMi,
  elemeSebebi,
  ortakBaglamSatirlari,
  rotaHashleri,
  rotaSatiriMi,
  satirlaraBol,
  yeniSatirlariSec,
} from "../lib/kaynaklar/onFiltre.ts";
import { karisikRotaDuzelt, rotaAyniSatirdaMi, rotaSatiriniBul } from "../lib/kaynaklar/rotaDogrula.ts";
import { altAltaRota, yuklemeIlanlariMetinden } from "../lib/ai/ilanCozumle.ts";
import { ilanYurtDisiMi, tamamiYurtDisiMi, yurtDisiMetinMi } from "../lib/kaynaklar/yurtDisi.ts";
import { ilanMetniTemizle } from "../lib/ilanGorunum.ts";
import { ilanPaylasCoz, ilanPaylasYolu } from "../lib/ilanPaylas.ts";
import { istanbulYakaBul } from "../lib/istanbulYaka.ts";
import { hepsiKoridorDisiMi } from "../lib/kaynaklar/koridorOnEleme.ts";
import { batchRotaTekrariMi } from "../lib/kaynaklar/kaydet.ts";
import { parcaYukMu } from "../lib/kaynaklar/parcaYuk.ts";
import {
  gonderenTelefonu,
  hizSiniriHatasiMi,
  whatsappLinkleri,
  whatsappMetni,
  yukGrubuAdiMi,
} from "../lib/kaynaklar/whatsapp.ts";
import { katilimRedSebebi, yukBasligiMi } from "../lib/bolgeler.ts";
import { koridorKaydaAlinirMi, VARSAYILAN_KORIDOR_ILLER } from "../lib/koridor.ts";
import { ocrTabloDuzlestir } from "../lib/kaynaklar/fotoOku.ts";
import { whatsappMesajUrl } from "../lib/whatsapp.ts";
import {
  cookieEditoruPlaywrightaCevir,
  fbDisBaglantiCoz,
  fbGonderiTazeMi,
  fbUyeSayisiCoz,
} from "../lib/kaynaklar/facebook.ts";
import {
  fbCopGonderiMi,
  fbGrupAdiKesinCikisSebebi,
  fbKoridorYukSinyaliMi,
} from "../lib/kaynaklar/fbBudama.ts";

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

test("telefonlariCikar ve irtibatTelefonuBul: 0'sız, parantezli, 0090 ve wa.me numaralarını çözer; Facebook URL ID'lerini yakalamaz", () => {
  assert.deepEqual(telefonlariCikar("Ankara -> Bursa 13.60 tır 532 123 45 67"), ["05321234567"]);
  assert.deepEqual(telefonlariCikar("İrtibat: 0 (542) 111-22-33"), ["05421112233"]);
  assert.deepEqual(telefonlariCikar("Tel: 0090 533 987 65 43"), ["05339876543"]);
  assert.deepEqual(telefonlariCikar("WhatsApp: https://wa.me/905354443322"), ["05354443322"]);
  assert.equal(irtibatTelefonuBul("İRT NO: 532 123 45 67"), "05321234567");
  // URL içindeki 10 haneli grup/gönderi ID'si veya alt satıra taşan fiyat telefon sayılmaz
  assert.deepEqual(telefonlariCikar("https://www.facebook.com/groups/5321234567/posts/5441234567"), []);
  assert.deepEqual(telefonlariCikar("Navlun 532\n123 45 67 TL"), []);
});

test("elemeSebebi ve bosAracYukAriyorMu: 7/24 telefon hatasını, çıkış ilanını ve araç aranıyor yüklerini korur; boş araç şoförünü eler", () => {
  const koridor = new Set(["Ankara", "Bursa", "İstanbul", "Kocaeli"]);
  // Eskiden "7/24" -> "7 24" olup içindeki "7 24" dizisi yüzünden bu telefonu SPAM sanıyordu!
  assert.equal(elemeSebebi("ANKARA -> BURSA KAPALI KASA 0544 127 24 35", koridor), null);
  assert.equal(elemeSebebi("ANKARA ÇIKIŞ İLANI -> BURSA 13.60 TIR 0532 111 22 33", koridor), null);
  assert.equal(elemeSebebi("ELİFSAN PLASTİK GEBZE -> ANKARA TIR 0532 111 22 33", koridor), null);
  assert.equal(elemeSebebi("ANKARA YÜKLEMELİ KAPALI KASA ACİL ARAÇ ARANIYOR 0532 111 22 33", koridor), null);

  // Şoförün boş aracına yük aradığı mesajlar elenir
  assert.equal(bosAracYukAriyorMu("Ankara'da boş tırım var İzmir'e yük arıyorum 0532 111 22 33"), true);
  assert.equal(elemeSebebi("Ankara'da boş tırım var Bursa'ya yük arıyorum 0532 111 22 33", koridor), "SPAM");
  // Gerçek yükçünün "yükümüz var araç aranıyor" mesajı elenmez
  assert.equal(bosAracYukAriyorMu("Ankara -> Bursa 24 ton yükümüz var 13.60 tır aranıyor 0532 111 22 33"), false);
});

test("illeriBul: 3 harfli kısaltma ekleri (İst'dan, Ank'dan, Çan'dan) ve OSB çakışmaları (Muradiye OSB, MKP) doğru çözülür", () => {
  assert.deepEqual(illeriBul("İst'dan Ank'ya 13.60 tır"), ["İstanbul", "Ankara"]);
  assert.deepEqual(illeriBul("Ank'dan İzm'den yükleme Çan'dan seramik"), ["Ankara", "İzmir", "Çanakkale"]);
  assert.equal(ilBul("Muradiye OSB"), "Manisa");
  assert.equal(ilBul("M.Kemalpaşa"), "Bursa");
  assert.equal(ilBul("MKP"), "Bursa");
  assert.equal(ilBul("GOSB"), "Kocaeli");
  assert.equal(ilBul("Tosçelik"), "Osmaniye");
  assert.equal(ilBul("Filyos"), "Zonguldak");
  // "vana", "iste" gibi kelimeler 3 harfli il sanılmaz
  assert.equal(ilBul("çelik vana malzemesi"), null);
});

test("istanbulYakaBul ve rotaSatiriniBul: Anadolu OSB/semtlerini korur ve listede doğru satırı bulur", () => {
  assert.equal(istanbulYakaBul("Ferhatpaşa"), "ANADOLU");
  assert.equal(istanbulYakaBul("Tuzla Aydınlı"), "ANADOLU");
  assert.equal(istanbulYakaBul("Akfırat"), "ANADOLU");
  assert.equal(istanbulYakaBul("İstanbul Avrupa / Anadolu"), "BILINMIYOR");
  assert.equal(istanbulYakaBul("Esenyurt"), "AVRUPA");

  const liste = "ANKARA YÜKLEMELİ:\nİSTANBUL ESENYURT 13.60 TIR\nİSTANBUL TUZLA 13.60 TIR\n0532 111 22 33";
  assert.equal(rotaSatiriniBul("Ankara", "Tuzla", liste), "İSTANBUL TUZLA 13.60 TIR");
});

test("fbGonderiTazeMi: Türkçe 15d (dakika), 2s (saat) ile 3g (gün) ve 2h (hafta) birimlerini karıştırmaz", () => {
  assert.equal(fbGonderiTazeMi("Özkan Lojistik · 15d ·"), true);
  assert.equal(fbGonderiTazeMi("Özkan Lojistik · 5 d ·"), true);
  assert.equal(fbGonderiTazeMi("Özkan Lojistik · 2s ·"), true);
  assert.equal(fbGonderiTazeMi("3D Lojistik · 10 dk ·"), true);
  assert.equal(fbGonderiTazeMi("Özkan Lojistik · 6s ·"), false);
  assert.equal(fbGonderiTazeMi("Özkan Lojistik · 3g ·"), false);
  assert.equal(fbGonderiTazeMi("Özkan Lojistik · 2h ·"), false);
  assert.equal(fbGonderiTazeMi("John Logistics · Just now · Public"), true);
  assert.equal(fbGonderiTazeMi("John Logistics · 3d · Public"), false);
});

test("yukGrubuAdiMi, katilimRedSebebi ve hepsiKoridorDisiMi: Sivas, Çanakkale, Malatya ve Samsun dahil tek ucu koridor dışı rotaları sıkı eler", () => {
  assert.equal(yukGrubuAdiMi("TÜRKİYE TIR KAMYON KAMYONET YÜK GRUBU"), true);
  assert.equal(yukGrubuAdiMi("NAKLİYECİLER YÜK PAZARI"), true);
  assert.equal(yukGrubuAdiMi("Sadece Panelvan Kamyonet Şehir İçi"), false);
  assert.equal(yukGrubuAdiMi("İkinci El Oto Pazarı"), false);

  assert.equal(katilimRedSebebi("Türkiye Nakliye Borsası (REKLAM YASAK - SOHBETSİZ)"), null);
  assert.equal(katilimRedSebebi("Ankara - Trabzon Tır Yük İlanları"), null);
  assert.equal(katilimRedSebebi("Karadeniz Yıldızı Lojistik"), null);
  assert.ok(katilimRedSebebi("Sivas Yük ve Nakliye İlanları"));
  // Patron 09.12: Doğu/Karadeniz dışındaki il grupları girilir (İst/Ank yükü de paylaşıyorlar)
  assert.equal(katilimRedSebebi("Çanakkale Tır Garajı"), null);
  assert.equal(katilimRedSebebi("Denizli Nakliye Grubu"), null);
  assert.equal(katilimRedSebebi("İzmir Tır Yükleri"), null);
  assert.ok(katilimRedSebebi("Malatya Nakliyeciler Grubu"));
  assert.ok(katilimRedSebebi("Samsun Yük Borsası"));

  // Varsayılan 35 il içinde Sivas, Çanakkale, Malatya, Samsun, Bartın, Karabük, Kastamonu, Yalova, Nevşehir, Denizli yer almaz
  assert.equal(VARSAYILAN_KORIDOR_ILLER.length, 35);
  for (const cikarilan of ["Sivas", "Çanakkale", "Malatya", "Samsun", "Bartın", "Karabük", "Kastamonu", "Yalova", "Nevşehir", "Denizli"]) {
    assert.equal(VARSAYILAN_KORIDOR_ILLER.includes(cikarilan), false, `${cikarilan} koridorda olmamalı`);
    assert.equal(koridorKaydaAlinirMi(VARSAYILAN_KORIDOR_ILLER, "Ankara", cikarilan), false);
    assert.equal(koridorKaydaAlinirMi(VARSAYILAN_KORIDOR_ILLER, cikarilan, "Ankara"), false);
  }
  assert.equal(koridorKaydaAlinirMi(VARSAYILAN_KORIDOR_ILLER, "Ankara", "Bursa"), true);
  assert.equal(koridorKaydaAlinirMi(VARSAYILAN_KORIDOR_ILLER, "Ankara", null), false);

  const koridor = new Set(["Ankara", "Kocaeli"]);
  // Tek ucu koridor dışında olan rotalar (hem Erzurum -> Ankara hem Ankara -> Erzurum) AI'den önce kapatılır
  assert.equal(hepsiKoridorDisiMi("ERZURUM -> ANKARA 13.60 TIR\n0532 111 22 33", koridor), true);
  assert.equal(hepsiKoridorDisiMi("SAMSUN -> ANKARA 13.60 TIR\n0532 111 22 33", koridor), true);
  assert.equal(hepsiKoridorDisiMi("ANKARA -> SİVAS 13.60 TIR\n0532 111 22 33", koridor), true);
  assert.equal(hepsiKoridorDisiMi("ANKARA -> KOCAELİ 13.60 TIR\n0532 111 22 33", koridor), false);
  // Karma listede bir rota koridor dışı olsa bile diğer satır çözülmemişse tüm mesaj çöpe atılmaz
  assert.equal(
    hepsiKoridorDisiMi("ANKARA -> ERZURUM 13.60 TIR\nORGANİZE SANAYİ -> KOCAELİ 13.60 TIR\n0532 111 22 33", koridor),
    false
  );
});

test("rotaSatiriMi ve yeniSatirlariSec: 'DÜZCE YÜKLEMELİ 13.60 TIR' ortak çıkış başlığını rota satırı sanıp silmez", () => {
  assert.equal(rotaSatiriMi("DÜZCE YÜKLEMELİ 13.60 TIR"), false);
  assert.equal(rotaSatiriMi("👉 ANKARA YÜKLEMELİ KOMPLE TIR"), false);

  const ilkListe = "DÜZCE YÜKLEMELİ 13.60 TIR\nANKARA 13.60 KAPALI\n0532 111 22 33";
  const bilinen = new Set(rotaHashleri(ilkListe));
  const yeniListe = "DÜZCE YÜKLEMELİ 13.60 TIR\nANKARA 13.60 KAPALI\nBURSA 13.60 TENTELİ\n0532 111 22 33";
  const secim = yeniSatirlariSec(yeniListe, bilinen);
  assert.equal(secim.atlanan, 1);
  assert.ok(secim.metin.includes("DÜZCE YÜKLEMELİ 13.60 TIR"), "Ortak çıkış başlığı korunmalı");
  assert.ok(secim.metin.includes("BURSA 13.60 TENTELİ"), "Yeni eklenen varış satırı korunmalı");

  // Tek satırlı açık varışlı yükleme mesajı da düşmez
  const tekSatir = "ANKARA YÜKLEMELİ 13.60 TIR 0532 111 22 33";
  const tekSecim = yeniSatirlariSec(tekSatir, new Set());
  assert.equal(tekSecim.atlanan, 0);
  assert.equal(tekSecim.metin, tekSatir);
});

test("fbBudama: yabancı/alakasız grup adlarını yakalar, tır koridor yük sinyalini dedup öncesinde korur", () => {
  const koridor = new Set(["Ankara", "Bursa", "İzmir", "Kocaeli", "Mersin"]);

  assert.ok(fbGrupAdiKesinCikisSebebi("İRAN IRAK ULUSLARARASI NAKLİYECİLER", koridor));
  assert.ok(fbGrupAdiKesinCikisSebebi("Грузоперевозки СНГ", koridor));
  assert.ok(fbGrupAdiKesinCikisSebebi("Sadece Panelvan Kamyonet Şehir İçi", koridor));
  assert.ok(fbGrupAdiKesinCikisSebebi("Erzurum Kars Ağrı Yük Grubu", koridor));
  assert.equal(fbGrupAdiKesinCikisSebebi("TÜRKİYE TIR KAMYON YÜK İLANLARI", koridor), null);
  assert.equal(fbGrupAdiKesinCikisSebebi("ANKARA BURSA NAKLİYE BORSASI", koridor), null);

  // Dedup öncesi koridor yük sinyali kalkanı (iki ucu da koridorda veya açık varışlı koridor yüklemesi)
  assert.equal(fbKoridorYukSinyaliMi("ANKARA -> BURSA 13.60 KAPALI TIR 0532 111 22 33", koridor), true);
  assert.equal(fbKoridorYukSinyaliMi("ERZURUM -> ANKARA DÖNÜŞ YÜKÜ 13.60 TIR 0532 111 22 33", koridor), false);
  assert.equal(fbKoridorYukSinyaliMi("MERSİN YÜKLEMELİ 13.60 TENTELİ 0532 111 22 33", koridor), true);

  // Yurt dışı / kamyonet / boş araç koridor yük sinyali sayılmaz, çöp sayılır
  assert.equal(fbKoridorYukSinyaliMi("İSTANBUL -> ALMANYA FRİGO 0532 111 22 33", koridor), false);
  assert.equal(fbKoridorYukSinyaliMi("ANKARA -> BURSA DOBLO PANELVAN 0532 111 22 33", koridor), false);
  assert.equal(fbKoridorYukSinyaliMi("Ankara'da boş tırım var Bursa'ya yük arıyorum 0532 111 22 33", koridor), false);
  assert.equal(fbCopGonderiMi("İSTANBUL -> ALMANYA FRİGO 0532 111 22 33"), true);
  assert.equal(fbCopGonderiMi("ANKARA -> BURSA DOBLO PANELVAN 0532 111 22 33"), true);
  assert.equal(fbCopGonderiMi("ANKARA -> BURSA 13.60 TIR KAMYON KAMYONET 0532 111 22 33"), false);
});

test("whatsappMetni ve gonderenTelefonu: düzenlenen mesajları, alıntıları, iPhone vCard'ı ve şoför sorusu korumasını doğru işler", () => {
  // Baileys v7 editedMessage -> protocolMessage.editedMessage katmanı
  const duzenlenen = whatsappMetni({
    editedMessage: {
      message: {
        protocolMessage: {
          editedMessage: {
            extendedTextMessage: { text: "ANKARA -> BURSA 13.60 TIR 0532 111 22 33" },
          },
        },
      },
    },
  });
  assert.equal(duzenlenen, "ANKARA -> BURSA 13.60 TIR 0532 111 22 33");

  // Aynı komisyoncu eski ilanını alıntılayıp "GÜNCEL" yazdığında birleşir
  const ayniKisiAlinti = whatsappMetni(
    {
      extendedTextMessage: {
        text: "GÜNCEL ACİL ARAÇ LAZIM",
        contextInfo: {
          participant: "905321112233@s.whatsapp.net",
          quotedMessage: { conversation: "ANKARA -> İZMİR 13.60 TENTELİ TIR" },
        },
      },
    },
    0,
    "905321112233@s.whatsapp.net"
  );
  assert.ok(ayniKisiAlinti?.includes("ANKARA -> İZMİR") && ayniKisiAlinti?.includes("GÜNCEL"));

  // Farklı bir şoför "Fiyat nedir?" diye sorduğunda alıntı birleştirilip şoförün numarası ilana yapıştırılmaz!
  const soforSorusu = whatsappMetni(
    {
      extendedTextMessage: {
        text: "Abi kaç ton fiyat nedir?",
        contextInfo: {
          participant: "905321112233@s.whatsapp.net",
          quotedMessage: { conversation: "ANKARA -> İZMİR 13.60 TENTELİ TIR" },
        },
      },
    },
    0,
    "905449998877@s.whatsapp.net"
  );
  assert.equal(soforSorusu, "Abi kaç ton fiyat nedir?");

  // iPhone parantezli vCard ve kurumsal/hosted JID telefon çıkarımı
  const vcard = whatsappMetni({
    contactMessage: {
      displayName: "Özkan Lojistik",
      vcard: "BEGIN:VCARD\nTEL;type=CELL:+90 (532) 444 55 66\nEND:VCARD",
    },
  });
  assert.ok(vcard?.includes("05324445566"));
  assert.equal(gonderenTelefonu({ participantAlt: "905351234567_1:0@hosted" }), "05351234567");
  assert.equal(gonderenTelefonu({ participant: "903124445566@s.whatsapp.net" }), "03124445566");
});

test("OCR tablo düzleştirme, iPhone kıvrık kesme işareti, bitişik şehirler, emoji ve sabit hat telefonlar eksiksiz çözülür", () => {
  const mdTablo = ocrTabloDuzlestir(
    "<think>tablo okunuyor</think>\n| ÇIKIŞ | VARIŞ | ARAÇ |\n| --- | --- | --- |\n| ANKARA OSTİM | İZMİR ALİAĞA | 13.60 TENTELİ |"
  );
  assert.ok(mdTablo.includes("ANKARA OSTİM - İZMİR ALİAĞA - 13.60 TENTELİ"));

  // Çok sütunlu pipe (|) satırı parçalanmaz, aynı satırda kalır
  const satirlar = satirlaraBol("ANKARA OSTİM | İZMİR ALİAĞA | 13.60 TENTELİ | 24 TON");
  assert.equal(satirlar.length, 1);
  assert.ok(satirlar[0].includes("ANKARA") && satirlar[0].includes("İZMİR"));

  // iPhone kıvrık kesme işareti (’), bitişik şehirler ve noktalı il kısaltmaları
  const yon = acikYonBul("İZMİR’E ANKARA’DAN 13.60 TIR");
  assert.deepEqual(yon, { cikisIl: "Ankara", varisIl: "İzmir" });
  assert.deepEqual(illeriBul("BOLUBURSA 13.60 TIR"), ["Bolu", "Bursa"]);
  assert.deepEqual(illeriBul("ANKARADANİZMİRE KAPALI TIR"), ["Ankara", "İzmir"]);
  assert.equal(ilBul("Ç.KALE"), "Çanakkale");
  assert.equal(ilBul("K.KALE"), "Kırıkkale");

  // Emoji rakamlı cep, geniş OCR boşluklu cep, sabit hat ve 0850 kurumsal numara + büyük Türkçe İ/Ç sinyal testi
  assert.deepEqual(telefonlariCikar("İrtibat: 0️⃣5️⃣3️⃣2️⃣ 111 22 33"), ["05321112233"]);
  assert.deepEqual(telefonlariCikar("Tel: 0544   123   45   67 / 0312 345 67 89 / 0850 222 33 44"), [
    "05441234567",
    "03123456789",
    "08502223344",
  ]);
  assert.equal(elemeSebebi("ANKARA/İZMİR AÇIK TIR", new Set(["Ankara", "İzmir"])), null);
});

test("GEBZE+TUZLA YÜKLEME, TUZLA+ŞEKERPINAR YÜKLER / İNDİRİR ve paylaşım linki doğru çalışır", () => {
  const gorsel1 = [
    "TUZLA YÜKLEME",
    "ODAK LOJİSTİK",
    "05348245941",
    "chatbridge.tr",
    "GEBZE+TUZLA YÜKLEME",
    "DİYARBAKIR KAPALI TIR 0-15 TON",
    "ÇORUM KAPALI TIR 0-15 TON",
    "AKSARAY+MERSİN KAPALI TIR 0-15 TON",
  ].join("\n");

  assert.equal(cokluYuklemeBasligiMi("GEBZE+TUZLA YÜKLEME"), true);
  assert.equal(rotaSatiriMi("GEBZE+TUZLA YÜKLEME"), false);
  assert.equal(rotaAyniSatirdaMi("Gebze", "Tuzla", gorsel1), false);
  assert.equal(rotaAyniSatirdaMi("Gebze + Tuzla", "Çorum", gorsel1), true);
  assert.equal(rotaAyniSatirdaMi("Gebze + Tuzla", "Aksaray + Mersin", gorsel1), true);

  const secilen1 = yeniSatirlariSec(gorsel1, new Set());
  assert.ok(!secilen1.metin.includes("chatbridge.tr"));
  assert.ok(secilen1.metin.indexOf("GEBZE+TUZLA YÜKLEME") < secilen1.metin.indexOf("ÇORUM KAPALI TIR"));

  const gorsel2 = [
    "🔥BU GÜN YÜKLEME🔥",
    "ADANA SARIÇAM İNDİRİR",
    "🔥KAPALI TIR🔥",
    "ÇANAKKALE MERKEZ İNDİRİR",
    "🔥KAPALI TIR🔥",
    "05449287328",
    "THERMO LOJİSTİK",
    "chatbridge.tr",
    "TUZLA+ŞEKERPINAR YÜKLER",
    "TUZLA+ŞEKERPINAR YÜKLER",
  ].join("\n");

  assert.equal(cokluYuklemeBasligiMi("TUZLA+ŞEKERPINAR YÜKLER"), true);
  assert.equal(rotaSatiriMi("TUZLA+ŞEKERPINAR YÜKLER"), false);
  assert.equal(rotaSatiriMi("ADANA SARIÇAM İNDİRİR"), true);
  assert.equal(rotaAyniSatirdaMi("Tuzla", "Şekerpınar", gorsel2), false);
  assert.equal(rotaAyniSatirdaMi("Tuzla + Şekerpınar", "Adana Sarıçam", gorsel2), true);

  const rotalar2 = hamRotalariCikar(gorsel2);
  assert.ok(rotalar2.some((r) => r.cikisIl === "İstanbul" && r.varisIl === "Adana"));
  assert.ok(!rotalar2.some((r) => r.cikisIl === "İstanbul" && r.varisIl === "Kocaeli"));

  // Temiz metin ve imzalı paylaşım linki doğrulaması
  const temiz = ilanMetniTemizle(`[araç tipi] ${gorsel2}`);
  assert.ok(!temiz.includes("chatbridge.tr"));
  assert.equal((temiz.match(/TUZLA\+ŞEKERPINAR YÜKLER/g) || []).length, 1);

  const yol = ilanPaylasYolu(1453);
  assert.ok(yol.startsWith("/ilan/1453-"));
  assert.equal(ilanPaylasCoz(yol.slice("/ilan/".length)), 1453);
  assert.equal(ilanPaylasCoz(yol.slice("/ilan/".length).replace("1453-", "1454-")), null);
  assert.equal(ilanPaylasCoz("1453-0000000000"), null);
});

test("yurt dışı (Romanya, Bulgaristan, Rusya, small-caps bayrak) kesin elenir; kısa ve bloklu yükleme-boşaltma yönü doğru çözülür", () => {
  const hnLojistikBayrak = [
    "*YÜKLEME : 🇹🇷MANİSA*",
    "*BOŞALTMA : 🇷🇴SİBİU*",
    "*0-7 TON*",
    "*TENTE ARAÇ VE FİYAT İMKANI GEREKLİ YÜK HAZIR*",
    "-------------------------",
    "*YÜKLEME : 🇷🇴ROMANYA*",
    "*BOŞALTMA : 🇧🇬PLOVDİV*",
    "*0-22 TON*",
    "-------------------------",
    "*YÜKLEME : 🇹🇷MERSİN*",
    "*BOŞALTMA : 🇷🇺KRASNODAR*",
    "-------------------------",
    "*YÜKLEME : 🇷🇺RUSYA*",
    "*BOŞALTMA : 🇹🇷MERSİN*",
    "-------------------------",
    "*YÜKLEME : 🇹🇷İSTANBUL*",
    "*BOŞALTMA : 🇧🇬YAMBOL*",
    "Paylasan: 05397381090",
  ].join("\n");

  const hnLojistikSmallCaps = [
    "*YÜKLEME : ᴛʀMANİSA*",
    "*BOŞALTMA : ʀᴏSİBİU*",
    "-------------------------",
    "*YÜKLEME : ʀᴏROMANYA*",
    "*BOŞALTMA : ʙɢPLOVDİV*",
    "-------------------------",
    "*YÜKLEME : ᴛʀMERSİN*",
    "*BOŞALTMA : ʀᴜKRASNODAR*",
    "Paylasan: 05397381090",
  ].join("\n");

  const koridor = new Set(VARSAYILAN_KORIDOR_ILLER);
  assert.equal(yurtDisiMetinMi(hnLojistikBayrak), true);
  assert.equal(yurtDisiMetinMi(hnLojistikSmallCaps), true);
  assert.equal(tamamiYurtDisiMi(hnLojistikBayrak), true);
  assert.equal(tamamiYurtDisiMi(hnLojistikSmallCaps), true);
  assert.equal(elemeSebebi(hnLojistikBayrak, koridor), "BOLGE_DISI");
  assert.equal(elemeSebebi(hnLojistikSmallCaps, koridor), "BOLGE_DISI");
  assert.equal(ilanYurtDisiMi({ nereden: "Manisa", nereye: "Mersin" }, hnLojistikBayrak), true);
  assert.equal(yuklemeIlanlariMetinden(hnLojistikBayrak, koridor).length, 0);
  // Farklı "---" kutularındaki Manisa (1. kutu) ve Mersin (5. kutu) asla birleştirilemez!
  assert.equal(rotaAyniSatirdaMi("Manisa", "Mersin", hnLojistikBayrak), false);

  // 🇹🇷MANİSA / ᴛʀMANİSA yer adı yurt içinde sorunsuz çözülür
  assert.equal(ilBul("🇹🇷MANİSA"), "Manisa");
  assert.equal(ilBul("ᴛʀMANİSA"), "Manisa");

  // Kısa ve etiketli mesajlarda YÜKLEME / BOŞALTMA önek ve sonek yönleri (ters yazılsa bile!)
  assert.deepEqual(acikYonBul("*YÜKLEME : MANİSA*\n*BOŞALTMA : ANKARA*"), {
    cikisIl: "Manisa",
    varisIl: "Ankara",
  });
  assert.deepEqual(acikYonBul("*BOŞALTMA : ANKARA*\n*YÜKLEME : MANİSA*"), {
    cikisIl: "Manisa",
    varisIl: "Ankara",
  });
  assert.deepEqual(acikYonBul("BOŞALTMA BURSA YÜKLEME KONYA 13.60 TIR"), {
    cikisIl: "Konya",
    varisIl: "Bursa",
  });
  assert.deepEqual(acikYonBul("Uşak'a Konya'dan 13.60 tır"), {
    cikisIl: "Konya",
    varisIl: "Uşak",
  });
  const kisaTers = altAltaRota("*BOŞALTMA : BURSA*\n*YÜKLEME : ANKARA*\n*TENTELİ TIR*");
  assert.equal(kisaTers?.cikisIl, "Ankara");
  assert.equal(kisaTers?.varisIl, "Bursa");

  // Yurt içi "---" bloklu mesajda yalnız aynı kutudaki çift geçer, çapraz kutu geçmez
  const yurtIciBloklu = [
    "*YÜKLEME : ANKARA*",
    "*BOŞALTMA : BURSA*",
    "*13.60 TIR*",
    "---------------------",
    "*YÜKLEME : KONYA*",
    "*BOŞALTMA : İZMİR*",
    "*13.60 TIR*",
  ].join("\n");
  assert.equal(rotaAyniSatirdaMi("Ankara", "Bursa", yurtIciBloklu), true);
  assert.equal(rotaAyniSatirdaMi("Konya", "İzmir", yurtIciBloklu), true);
  assert.equal(rotaAyniSatirdaMi("Ankara", "İzmir", yurtIciBloklu), false);

  // "0-7 TON TENTE ARAÇ" (13.60/tır/dorse yok) hafif/parça iş olarak yakalanır
  assert.equal(
    parcaYukMu(
      { yukTipi: null, tonaj: 7, nereden: "Manisa", nereye: "Bursa" },
      "MANİSA - BURSA 0-7 TON TENTE ARAÇ LAZIM\n05397381090"
    ),
    true
  );
});

test("acikYonBul: 'X yükleme' satırı alt satırdaki şehre kaymaz (04.12.2026 ters ilan)", () => {
  assert.deepEqual(acikYonBul("Ankara Gölbaşı yükleme\nİstanbul Sultanbeyli Yük üstü hafif\n5363215390"), {
    cikisIl: "Ankara",
    varisIl: "İstanbul",
  });
  assert.deepEqual(acikYonBul("Manisa Kırkağaç yükleme\nİstanbul Kartal 1360 açık\n5363215390"), {
    cikisIl: "Manisa",
    varisIl: "İstanbul",
  });
  assert.deepEqual(acikYonBul("YÜKLEME: KONYA\nBOŞALTMA: BURSA"), { cikisIl: "Konya", varisIl: "Bursa" });
  assert.deepEqual(acikYonBul("Bursa boşaltma\nKonya yükleme"), { cikisIl: "Konya", varisIl: "Bursa" });
  assert.deepEqual(acikYonBul("İzmir iner\nAnkara 13.60 tır"), { cikisIl: "Ankara", varisIl: "İzmir" });
  // Aynı satırda rota + alt satırda tek başına "YÜKLEME": yön ters dönmemeli
  assert.deepEqual(
    acikYonBul("Yükleme Yeri : *ESENYURT*\nİndirme Yeri : *TUZLA+ERENLER*\nAraç Türü : *TENTELİ TIR*"),
    { cikisIl: "İstanbul", varisIl: "Sakarya" },
  );
  const sile = acikYonBul("ŞİLE - SÖKE\nYARIN YÜKLEME");
  assert.ok(sile === null || sile.cikisIl === "İstanbul", JSON.stringify(sile));
  assert.deepEqual(acikYonBul("Kırşehir mucurdan Bursa\n13.60 tır seri yükleme"), { cikisIl: "Kırşehir", varisIl: "Bursa" });
});

test("damper / frigo / parça grubuna girilmez, tır seçeneği yazan karışık gruba girilir", async () => {
  const { girilmeyecekGrupAdiMi } = await import("../lib/kaynaklar/whatsapp.ts");
  assert.ok(girilmeyecekGrupAdiMi("EROLLAR LOJISTIK DAMPER 6🚨"));
  assert.ok(girilmeyecekGrupAdiMi("❄FRİGO İŞ PAYLAŞIM ❄"));
  assert.ok(girilmeyecekGrupAdiMi("🚩İstanbul Çıkısli Parça Yük 🚩"));
  assert.equal(girilmeyecekGrupAdiMi("FRİGO&TENTE TAŞIMACILIĞI"), null);
  assert.equal(girilmeyecekGrupAdiMi("Türkiye Geneli Her Yöne 7/24 Süreli Yük4"), null);
  assert.equal(girilmeyecekGrupAdiMi("Türkiye Nakliye Birliği Ege Bölgesi 3"), null);
});

test("yurt dışı: tek bir Irak/Erbil satırı alt alta ya da bloklu yazılmış yurt içi listeyi öldürmez; tamamı yurt dışı olan elenmeye devam eder (13.12 facebook.log)", () => {
  const koridor = new Set(VARSAYILAN_KORIDOR_ILLER);
  // (a) canlı log: dikey yazım, çıkış bir satırda varış alt satırda (kalın yazı iki satıra yayılmış)
  const dikey = "*ANKARA KOÇHİSAR\nİSTANBUL*\n*_1360 TIR*_\n*ANKARA POLATLI\nERZURUM*\n*_1360 TIR*_\n*ANKARA POLATLI\nIRAK ERBİL*\n0532 111 22 33";
  // (b) yükleme / boşaltma etiketli alt alta liste
  const etiketli = "Konya yükleme\nBursa boşaltma 13.60 tır\nMersin yükleme\nIrak Erbil boşaltma tır\n0532 111 22 33";
  // (c) "-----" bloklu kart biçimi: bir blok yurt içi, bir blok yurt dışı
  const bloklu = "YÜKLEME: Kocaeli Gebze\nBOŞALTMA: Konya\n13.60 tenteli\n-----\nYÜKLEME: Mersin\nBOŞALTMA: Erbil\ntır karneli\n0532 111 22 33";
  for (const m of [dikey, etiketli, bloklu]) {
    assert.equal(tamamiYurtDisiMi(m), false, m);
    assert.notEqual(elemeSebebi(m, koridor), "BOLGE_DISI", m);
  }
  assert.equal(ilanYurtDisiMi({ nereden: "Ankara Koçhisar", nereye: "İstanbul" }, dikey), false);
  assert.equal(ilanYurtDisiMi({ nereden: "Kocaeli Gebze", nereye: "Konya" }, bloklu), false);
  // Yurt dışı ilanın kendisi kayıtta yine elenir
  assert.equal(ilanYurtDisiMi({ nereden: "Ankara Polatlı", nereye: "Irak Erbil" }, dikey), true);
  assert.equal(ilanYurtDisiMi({ nereden: "Mersin", nereye: "Erbil" }, bloklu), true);

  // Tamamı yurt dışı: elenmeye devam
  const tahran = "Mersin tahran 4 tente araç tır karneli 0/25 ton hammade ödeme peşin 05516820782";
  const tahranListe = "MERSİN - TAHRAN 13.60 TIR\nMERSİN - TEBRİZ TENTELİ\n0532 111 22 33";
  // Yurt dışı başlıklı, işaretsiz alt alta varış listesi birleştirilmez
  const rostov = "RUSYA ROSTOV YÜKLEMELİ\nKONYA\nANKARA\nBURSA\n13.60 TIR 0532 111 22 33";
  const bloksuzKarisik = "YÜKLEME: MERSİN\nBOŞALTMA: 🇷🇺KRASNODAR\nYÜKLEME: 🇷🇺RUSYA\nBOŞALTMA: MERSİN\n0532 111 22 33";
  for (const m of [tahran, tahranListe, rostov, bloksuzKarisik]) {
    assert.equal(tamamiYurtDisiMi(m), true, m);
    assert.equal(elemeSebebi(m, koridor), "BOLGE_DISI", m);
  }
});

test("sadelestir: matematik kalın/italik ve small-caps yazılı ilanlar IL_YOK ile elenmez (13.12 facebook.log)", () => {
  const koridor = new Set(VARSAYILAN_KORIDOR_ILLER);
  assert.deepEqual(illeriBul("𝐀𝐍𝐊𝐀𝐑𝐀 - 𝐁𝐔𝐑𝐒𝐀 13.60 tır"), ["Ankara", "Bursa"]);
  assert.deepEqual(illeriBul("𝑩𝑨𝑳𝑰𝑲𝑬𝑺İ𝑹 𝑩𝑨𝑳𝒀𝑨 - 𝐀𝐍𝐊𝐀𝐑𝐀"), ["Balıkesir", "Ankara"]);
  assert.deepEqual(illeriBul("yük var ᴀɴᴋᴀʀᴀ ɪᴢᴍɪʀ ᴛᴇɴᴛᴇ"), ["Ankara", "İzmir"]);
  assert.equal(elemeSebebi("𝐀𝐍𝐊𝐀𝐑𝐀 - 𝐁𝐔𝐑𝐒𝐀 13.60 tır 0533 111 22 33", koridor), null);
  assert.equal(elemeSebebi("yük var ᴀɴᴋᴀʀᴀ ɪᴢᴍɪʀ ᴛᴇɴᴛᴇ 0533 111 22 33", koridor), null);
  // ᴛʀ / 🇹🇷 öneki hâlâ ayrılır ("trmanisa" olmaz), telefon ve 13.60 bozulmaz
  assert.equal(ilBul("ᴛʀMANİSA"), "Manisa");
  assert.deepEqual(telefonlariCikar("𝐀𝐍𝐊𝐀𝐑𝐀 - 𝐁𝐔𝐑𝐒𝐀 13.60 tır 0533 111 22 33"), telefonlariCikar("ANKARA - BURSA 13.60 tır 0533 111 22 33"));
  // Yabancı small-caps ülke kodu yine elenir
  assert.equal(yurtDisiMetinMi("*BOŞALTMA : ʀᴏSİBİU*"), true);
});

test("illeriBul: Niğde Bor yalnız rota bağlamında tanınır; bor madeni / Eti Bor / Borçka karışmaz", () => {
  assert.deepEqual(illeriBul("Bor - Hasanoğlan tenteli tır"), ["Niğde", "Ankara"]);
  assert.deepEqual(illeriBul("Bor'dan Ankara'ya 13.60 tır"), ["Niğde", "Ankara"]);
  assert.deepEqual(illeriBul("Ankara → Bor tır"), ["Ankara", "Niğde"]);
  assert.equal(ilBul("Bor"), "Niğde");
  assert.deepEqual(illeriBul("bor madeni yükü Ankara"), ["Ankara"]);
  assert.deepEqual(illeriBul("ETİ BOR - ANKARA"), ["Ankara"]);
  assert.deepEqual(illeriBul("Borçka Artvin"), ["Artvin"]);
  assert.deepEqual(illeriBul("Bora bey Ankara Konya"), ["Ankara", "Konya"]);
});

test("21.12: 'boş arabam var işi olan varmı' boş araç; yük listesi değil", async () => {
  const { bosAracYukAriyorMu } = await import("../lib/kaynaklar/onFiltre");
  assert.equal(bosAracYukAriyorMu("Selamın aleyküm Ankara temelliden Gebze’ye boş arabam var işi olan varmı"), true);
  assert.equal(bosAracYukAriyorMu("Ankara Sincan boş aracımız var yükü olan var mı 0532 000 00 00"), true);
  assert.equal(bosAracYukAriyorMu("ANKARA > İST GÖZTEPE AÇIK TIR\nTEL 0534 000 00 00"), false);
  assert.equal(bosAracYukAriyorMu("Ankara İzmit yükümüz var boş aracı olan arasın 0532 000 00 00"), false);
});

test("21.12: 'İst. Kağthane' yazım hatası Avrupa sayılır", async () => {
  const { istanbulYakaBul } = await import("../lib/istanbulYaka");
  assert.equal(istanbulYakaBul("İst. Kağthane"), "AVRUPA");
  assert.notEqual(istanbulYakaBul("İst Bostancı"), "AVRUPA");
});

test("iki yük karışmaz: üstteki tam rota alttaki yükleme başlığına yapıştırılmaz (Kurşunlu ~ İvedik)", () => {
  const m =
    "EMİN GRUP NAKLİYAT\n0552 111 22 33\n▪️KURŞUNLU ~ İVEDİK AÇIK TIR\nPRESLİ HURDA KAĞIT 21,000₺\nANKARA GÖLBAŞI YÜKLER\n⬇️⬇️⬇️\n_TEKİRDAĞ KAPAKLI 1220+kdv";
  const dogru = { nereden: "KURŞUNLU", nereye: "İVEDİK" };
  assert.deepEqual(karisikRotaDuzelt("Ankara Gölbaşı", "Kurşunlu ~ İvedik", m), dogru);
  assert.deepEqual(karisikRotaDuzelt("Ankara Gölbaşı", "Kurşunlu", m), dogru);
  // Doğru okunanlara dokunulmaz
  assert.equal(karisikRotaDuzelt("Kurşunlu", "İvedik", m), null);
  assert.equal(karisikRotaDuzelt("Ankara Gölbaşı", "Tekirdağ Kapaklı", m), null);
  // Başlık üstteyse çoklu boşaltma olabilir
  assert.equal(karisikRotaDuzelt("Konya", "Manisa - İzmir", "KONYA YÜKLER\nMANİSA - İZMİR 13.60 TIR\n0532 111 22 33"), null);
  // Alttaki başlığın kendi varışı yoksa üstteki satır onun varışıdır
  assert.equal(karisikRotaDuzelt("Konya", "Manisa - İzmir", "MANİSA - İZMİR 13.60 TIR\nKONYA YÜKLER\n0532 111 22 33"), null);
});

test("ilçe adının son hecesi yön eki sayılmaz (Düzce Yığılca, Eskişehir Mahmudiye)", () => {
  assert.deepEqual(satirYonuSec("DÜZCE YIĞILCA-ANKARA 1360", "Düzce", "Ankara"), { cikisIl: "Düzce", varisIl: "Ankara" });
  assert.deepEqual(satirYonuSec("Eskişehir Mahmudiye >Bursa tır", "Eskişehir", "Bursa"), { cikisIl: "Eskişehir", varisIl: "Bursa" });
  assert.deepEqual(satirYonuSec("Ankara Çubuğa Bursadan tır", "Ankara", "Bursa"), { cikisIl: "Bursa", varisIl: "Ankara" });
});
