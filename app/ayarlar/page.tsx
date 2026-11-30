import AcikKabuk from "@/components/AcikKabuk";
import { yoneticiSayfasi } from "@/lib/yetki";
import Link from "next/link";
import { cikisYap } from "@/app/auth-actions";
import SifreDegistirForm from "@/components/SifreDegistirForm";
import HizliAraForm from "@/components/HizliAraForm";
import AiTercihForm from "@/components/AiTercihForm";
import YenidenIsleButonu from "@/components/YenidenIsleButonu";
import TestBildirimButonu from "@/components/TestBildirimButonu";
import KaynakForm from "@/components/KaynakForm";
import WaDavetForm from "@/components/WaDavetForm";
import FacebookCerezForm from "@/components/FacebookCerezForm";
import TelefonTuslari from "@/components/TelefonTuslari";
import AksiyonButonu from "@/components/AksiyonButonu";
import { prisma } from "@/lib/prisma";
import { aiTercihleriOku, autoDeployEnvAcikMi, sayacBaslangicGaranti } from "@/lib/ayarlar";
import { aiKullanilabilir } from "@/lib/ai/istemci";
import { telegramKullanilabilir } from "@/lib/bildirim/telegram";
import { pushAcikAnahtar } from "@/lib/bildirim/push";
import { kurustanGiris, tarihYaz } from "@/lib/para";
import { KAYNAK_TUR_ADLARI, type KaynakTuru } from "@/lib/kaynaklar/tip";
import {
  TELEGRAM_UYE,
  grupDurumlari,
  telegramUyeKullanilabilir,
} from "@/lib/kaynaklar/telegramUye";
import { gecenSure } from "@/lib/ilanGorunum";
import {
  kaynakDurumDegistir,
  kaynakSil,
  kaynakTakibeAl,
} from "@/app/ai-actions";
import { elemeSayaclariOku } from "@/lib/kaynaklar/elemeSayac";
import { aiMaliyetOzeti } from "@/lib/ai/maliyetOzeti";
import AiMaliyetPaneli from "@/components/AiMaliyetPaneli";
import IlanModeliAnahtari from "@/components/IlanModeliAnahtari";
import SessizGruplar from "@/components/SessizGruplar";
import EngelliNumaralar from "@/components/yuk/EngelliNumaralar";
import { numaraGoster, yanlisNumaralar } from "@/lib/kaynaklar/yanlisNumara";
import { ayarlarBakimGaranti } from "@/lib/ayarlarBakim";
import {
  FACEBOOK_GRUP,
  FACEBOOK_ORTAK_HEDEF,
  fbDurumOku,
} from "@/lib/kaynaklar/facebook";
import { fbGrupVerimHaritasiOku } from "@/lib/kaynaklar/fbBudama";
import { sessizKaynaklar } from "@/lib/kaynaklar/verimsizKaynak";
import {
  WHATSAPP_GRUP,
  whatsappDavetAdaylari,
} from "@/lib/kaynaklar/whatsapp";

function bugunAy(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function yediGunOnceTarihi(): Date {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
}

export const dynamic = "force-dynamic";

function DurumRozeti({ tamam, ad }: { tamam: boolean; ad: string }) {
  return (
    <span
      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
        tamam
          ? "border-ok/35 bg-ok/12 text-ok"
          : "border-white/15 bg-white/5 text-fog"
      }`}
    >
      {ad} {tamam ? "hazır" : "yok"}
    </span>
  );
}

async function AyarlarSayfasiIcerik() {
  await yoneticiSayfasi(); // üye adres yazsa da açılmaz
  const ay = bugunAy();

  await ayarlarBakimGaranti();
  const fbDurum = fbDurumOku();

  const yediGunOnce = yediGunOnceTarihi();

  const [
    hizliAra,
    tercih,
    tumKaynaklar,
    bekleyenMesaj,
    gruplar,
    maliyet,
    eleme,
    pushAboneSayisi,
    sayacBaslangic,
    waDavetler,
    waTakip,
    ilanModeliAyar,
    fbUyariAyar,
    hamVerim7g,
    fbVerimHarita,
    sessizListe,
  ] = await Promise.all([
    prisma.ayar.findUnique({ where: { anahtar: "hizli_ara_telefon" } }),
    aiTercihleriOku(),
    prisma.ilanKaynagi.findMany({ orderBy: [{ tur: "asc" }, { ad: "asc" }] }),
    prisma.hamMesaj.count({ where: { islendi: false } }),
    grupDurumlari(),
    aiMaliyetOzeti(),
    elemeSayaclariOku(),
    prisma.pushAbone.count(),
    sayacBaslangicGaranti(),
    whatsappDavetAdaylari(),
    prisma.ilanKaynagi.count({
      where: { tur: WHATSAPP_GRUP, aktif: true, durum: "AKTIF" },
    }),
    prisma.ayar.findUnique({ where: { anahtar: "ai_ilan_modeli" } }),
    prisma.ayar.findUnique({ where: { anahtar: "fb_oturum_uyari_gun" } }),
    prisma.hamMesaj.groupBy({
      by: ["kaynakId"],
      where: {
        createdAt: { gte: yediGunOnce },
        islendi: true,
        OR: [
          {
            denemeSayisi: { gt: 0 },
            OR: [
              { hata: null },
              { hata: { contains: "ELENDI kaydı" } },
              { hata: { startsWith: "Kayıt adayıydı" } },
            ],
          },
          { hata: { startsWith: "ROTA_DEDUP" } },
        ],
      },
      _count: true,
    }),
    fbGrupVerimHaritasiOku(),
    sessizKaynaklar(),
  ]);

  const tercihGuncel = { ...tercih, sayacBaslangic };
  const verim7gHarita = new Map<number, number>(
    hamVerim7g
      .filter((x): x is typeof x & { kaynakId: number } => x.kaynakId !== null)
      .map((x) => [x.kaynakId, x._count])
  );
  const sessizSet = new Set(sessizListe.map((s) => s.id));

  const waAktifGruplar = tumKaynaklar.filter(
    (k) => k.tur === WHATSAPP_GRUP && k.aktif && k.durum === "AKTIF"
  );
  const waAltinSayi = waAktifGruplar.filter(
    (k) => (verim7gHarita.get(k.id) ?? 0) >= 5 || k.bulunanAdet >= 10
  ).length;
  const waYukGetirenSayi = waAktifGruplar.filter(
    (k) => (verim7gHarita.get(k.id) ?? 0) >= 1 || k.bulunanAdet >= 1
  ).length;

  const fbGruplar = tumKaynaklar.filter((k) => k.tur === FACEBOOK_GRUP);
  const fbOrtakKayit =
    fbGruplar.find((k) => k.hedef === FACEBOOK_ORTAK_HEDEF) ?? null;
  const fbGercekGruplar = fbGruplar.filter(
    (k) => k.hedef !== FACEBOOK_ORTAK_HEDEF
  );
  const fbAktif = fbGercekGruplar.filter((k) => k.aktif && k.durum === "AKTIF");
  const fbAday = fbGercekGruplar.filter((k) => k.durum === "ADAY");
  const fbElenen = fbGercekGruplar
    .filter((k) => !k.aktif || k.durum === "PASIF")
    .sort(
      (a, b) =>
        (b.sonTarama ?? b.createdAt).getTime() -
        (a.sonTarama ?? a.createdAt).getTime()
    );

  const fbKarneli = fbAktif
    .map((g) => {
      const ilan7g = verim7gHarita.get(g.id) ?? 0;
      const v = fbVerimHarita[String(g.id)];
      const adaySayi = v?.koridorAdayGonderi ?? 0;
      const okumaSayi = Math.max(g.sonMesajId ?? 0, v?.taramaSayisi ?? 0);
      const seviye: "ALTIN" | "AKTIF" | "DENEME" =
        ilan7g >= 3 || g.bulunanAdet >= 5 || adaySayi >= 8
          ? "ALTIN"
          : ilan7g >= 1 || g.bulunanAdet >= 1 || adaySayi >= 1
            ? "AKTIF"
            : "DENEME";
      const puan = ilan7g * 12 + adaySayi * 3 + g.bulunanAdet * 2;
      return { g, ilan7g, adaySayi, okumaSayi, seviye, puan };
    })
    .sort((a, b) => {
      const sira = { ALTIN: 0, AKTIF: 1, DENEME: 2 };
      if (sira[a.seviye] !== sira[b.seviye]) {
        return sira[a.seviye] - sira[b.seviye];
      }
      if (b.puan !== a.puan) return b.puan - a.puan;
      return a.g.ad.localeCompare(b.g.ad, "tr");
    });

  const fbAltinSayi = fbKarneli.filter((x) => x.seviye === "ALTIN").length;
  const fbYukGetirenSayi = fbKarneli.filter((x) => x.seviye !== "DENEME").length;
  const fbDenemeSayi = fbKarneli.filter((x) => x.seviye === "DENEME").length;
  const kaynaklar = tumKaynaklar.filter(
    (k) =>
      k.tur !== TELEGRAM_UYE &&
      k.tur !== WHATSAPP_GRUP &&
      k.tur !== FACEBOOK_GRUP
  );
  const adaylar = gruplar
    .filter((g) => g.durum === "ADAY")
    .sort(
      (a, b) =>
        (b.oncelik ?? 0) - (a.oncelik ?? 0) ||
        (b.uyeSayisi ?? 0) - (a.uyeSayisi ?? 0)
    );
  const takipteki = gruplar
    .filter((g) => g.durum === "AKTIF" && g.aktif)
    .sort((a, b) => {
      // Düşük isabet önce — çıkış kararı için
      const ia = a.koridorIsabet ?? 999;
      const ib = b.koridorIsabet ?? 999;
      if (ia !== ib) return ia - ib;
      return a.ad.localeCompare(b.ad, "tr");
    });
  const takipEdilmiyor = gruplar.filter(
    (g) => g.durum === "PASIF" || (g.durum === "AKTIF" && !g.aktif)
  );

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div className="reveal">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber">
          Sistem
        </p>
        <h1 className="font-display text-3xl font-extrabold text-paper">Ayarlar</h1>
      </div>

      <section id="ai" className="kart space-y-4 border-amber/20 p-4 sm:p-5 reveal reveal-d1">
        <div>
          <h2 className="font-display text-lg font-bold text-paper">
            Yapay zekâ
          </h2>
          <p className="text-sm text-fog">
            Yük bulucu, dönüş yükü ve bildirim tercihleri.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <DurumRozeti tamam={aiKullanilabilir()} ad="OpenAI" />
          <DurumRozeti tamam={telegramKullanilabilir()} ad="Telegram botu" />
          <DurumRozeti
            tamam={telegramUyeKullanilabilir()}
            ad="Telegram hesabı"
          />
          <DurumRozeti
            tamam={Boolean(tercih.telegramChatId)}
            ad="Telegram bağlantısı"
          />
          <DurumRozeti tamam={Boolean(pushAcikAnahtar())} ad="Push" />
          <DurumRozeti tamam={waTakip > 0} ad={`WhatsApp (${waTakip})`} />
          <DurumRozeti
            tamam={fbDurum.tarayiciKurulu && fbDurum.oturumKayitli && !fbUyariAyar?.deger}
            ad={`Facebook (${fbAktif.length})`}
          />
        </div>

        {!tercih.telegramChatId && telegramKullanilabilir() && (
          <p className="rounded-xl border border-amber/25 bg-amber/10 px-3 py-2.5 text-sm text-paper">
            Telegram&apos;da bota özelden <strong>/baglan</strong> yaz — bildirimler
            oraya gelmeye başlasın.
          </p>
        )}

        <AiTercihForm
          sehir={tercih.sehir || ""}
          rotalar={tercih.rotalar.join(", ")}
          minUcretYazi={tercih.minUcret ? kurustanGiris(tercih.minUcret) : ""}
          bolgeler={tercih.bolgeler}
          aracTipleri={tercih.aracTipleri}
          maxTonaj={String(tercih.maxTonaj)}
          anaUs={tercih.anaUs || ""}
          ekIller={tercih.ekIller.join(", ")}
          koridorIller={tercih.koridorIller.join(", ")}
          telegramAcik={tercih.telegramAcik}
          pushAcik={tercih.pushAcik}
          telegramUyeAcik={tercih.telegramUyeAcik}
          waSablon={tercih.waSablon}
          tdmKaraListe={tercih.tdmKaraListe}
          tdmGunlukLimit={String(tercih.tdmGunlukLimit)}
          katilimMinUye={String(tercih.katilimMinUye)}
          autoDeploy={tercih.autoDeploy}
          autoDeployEnv={autoDeployEnvAcikMi()}
          maliyet={tercih.maliyet}
          budama={tercih.budama}
          sayacBaslangic={tercihGuncel.sayacBaslangic}
          kesifKoridorKelimeler={tercih.kesifKoridorKelimeler.join("\n")}
        />

        <TestBildirimButonu />

        <YenidenIsleButonu />

        <AiMaliyetPaneli ozet={maliyet} />

        <IlanModeliAnahtari evren={Boolean(ilanModeliAyar?.deger?.startsWith("evren_zorla:"))} />

        <SessizGruplar />

        <div className="border-t border-white/8 pt-3">
          <h3 className="font-display text-base font-bold text-paper">
            Ana ekran ve bildirim
          </h3>
          <p className="mb-2 text-sm text-fog">
            Uygulama kapalıyken de yeni yük bildirimi gelsin.
            {pushAboneSayisi > 0
              ? ` · ${pushAboneSayisi} cihaz kayıtlı`
              : " · henüz cihaz yok"}
          </p>
          <TelefonTuslari acikAnahtar={pushAcikAnahtar()} ayarlarda />
        </div>
      </section>

      <section className="kart space-y-4 p-4 sm:p-5 reveal reveal-d2">
        <div>
          <h2 className="font-display text-lg font-bold text-paper">
            Telegram grupları
          </h2>
          <p className="text-sm text-fog">
            Üye olduğun uygun gruplar kendiliğinden takibe alınır. Mesajdaki
            t.me / @ grup linkleri ADAY olarak hasat edilir.{" "}
            <span className="text-paper/80">
              İsabet % = 7g rotalarda en az bir uç koridorda.
            </span>{" "}
            <a href="/ai/gruplar" className="text-amber underline">
              Kalite raporu →
            </a>
          </p>
        </div>

        {!telegramUyeKullanilabilir() ? (
          <p className="rounded-xl border border-amber/25 bg-amber/10 px-3 py-2.5 text-sm text-paper">
            Telegram hesabı bağlı değil. Bilgisayarda{" "}
            <strong>npm run telegram:oturum</strong> çalıştırıp çıkan{" "}
            <strong>TELEGRAM_SESSION</strong> anahtarını Netlify&apos;a ekle.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded-full border border-ok/35 bg-ok/12 px-2.5 py-1 text-ok">
              {takipteki.length} takipte
            </span>
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-fog">
              {adaylar.length} aday
            </span>
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-fog">
              {takipEdilmiyor.length} takip edilmiyor
            </span>
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-fog">
              {bekleyenMesaj} mesaj sırada
            </span>
          </div>
        )}

        {Object.keys(eleme).length > 0 && (
          <p className="rounded-xl border border-white/10 bg-white/4 px-3 py-2 text-xs text-fog">
            Bugün ön filtre:{" "}
            {Object.entries(eleme)
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => `${k}=${v}`)
              .join(" · ")}
          </p>
        )}

        {(
          [
            { baslik: "Takipte", liste: takipteki, limit: 25 },
            { baslik: "Aday", liste: adaylar, limit: 20 },
            { baslik: "Takip edilmiyor", liste: takipEdilmiyor, limit: 30 },
          ] as const
        ).map((bolum) =>
          bolum.liste.length === 0 ? null : (
            <div key={bolum.baslik} className="space-y-1.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-fog">
                {bolum.baslik} ({bolum.liste.length})
              </h3>
              {bolum.liste.slice(0, bolum.limit).map((g) => {
                const dusukIsabet =
                  g.durum === "AKTIF" &&
                  g.aktif &&
                  g.koridorIsabet !== null &&
                  g.koridorIsabet < 20 &&
                  g.mesajHafta >= 20;
                return (
                <div
                  key={g.id}
                  className={`rounded-xl border px-3 py-2 ${
                    dusukIsabet
                      ? "border-ember/40 bg-ember/10"
                      : "border-white/10 bg-white/4"
                  }`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-paper">
                        {g.ad}
                        {g.kullaniciAdi ? (
                          <span className="ml-1 font-normal text-fog">
                            @{g.kullaniciAdi}
                          </span>
                        ) : null}
                      </div>
                      <div className="break-words text-xs text-fog">
                        {g.durum === "ADAY"
                          ? [
                              g.oncelik > 0 ? `öncelik ${g.oncelik}` : null,
                              g.hasatKaynak || null,
                              g.uyeSayisi ? `${g.uyeSayisi} üye` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Aday"
                          : [
                              `${g.takipGun}g takip`,
                              `bugün ${g.cekilenBugun}çek/${g.kuyrukBugun}kuyruk`,
                              `7g ${g.mesajHafta}mesaj/${g.ilanHafta}ilan`,
                              g.koridorIsabet !== null
                                ? `isabet %${g.koridorIsabet}`
                                : "isabet —",
                              g.sonIlan
                                ? `son ilan: ${gecenSure(g.sonIlan)}`
                                : "son ilan: yok",
                              g.bekleyen > 0 ? `${g.bekleyen} sırada` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                      </div>
                      {dusukIsabet && (
                          <div className="mt-0.5 text-[11px] font-semibold text-ember">
                            Düşük koridor isabet — çıkış adayı
                          </div>
                        )}
                      <div className="mt-0.5 text-[11px] text-amber/90">
                        {g.teshis}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end">
                      {(g.durum === "ADAY" ||
                        g.durum === "PASIF" ||
                        !g.aktif) && (
                        <AksiyonButonu
                          calistir={kaynakTakibeAl.bind(null, g.id)}
                          etiket="Takibe al"
                          bekleyenEtiket="..."
                          sinif="rounded-lg border border-ok/30 px-2.5 py-1.5 text-xs font-semibold text-ok hover:bg-ok/10"
                        />
                      )}
                      {g.kullaniciAdi && (
                        <a
                          href={`https://t.me/${g.kullaniciAdi}`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-paper hover:bg-white/8"
                        >
                          Aç
                        </a>
                      )}
                      <AksiyonButonu
                        calistir={kaynakSil.bind(null, g.id)}
                        etiket="Sil"
                        bekleyenEtiket="..."
                        onay={`${g.ad} listeden çıkarılsın mı?`}
                        sinif="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ember/90 hover:bg-ember/10"
                      />
                    </div>
                  </div>
                  {(g.sonHata || Object.keys(g.elenenBugun).length > 0) &&
                    g.durum === "AKTIF" &&
                    g.aktif && (
                      <p className="mt-1.5 rounded-lg border border-white/10 bg-white/4 px-2 py-1 text-xs text-fog">
                        {g.sonHata
                          ? g.sonHata.slice(0, 140)
                          : `Eleme: ${Object.entries(g.elenenBugun)
                              .map(([k, v]) => `${k}=${v}`)
                              .join(" · ")}`}
                      </p>
                    )}
                </div>
                );
              })}
              {bolum.liste.length > bolum.limit && (
                <p className="text-xs text-fog">
                  …ve {bolum.liste.length - bolum.limit} daha.
                </p>
              )}
            </div>
          )
        )}
      </section>

      <section className="kart space-y-4 p-4 sm:p-5 reveal reveal-d3">
        <div>
          <h2 className="font-display text-lg font-bold text-paper">
            WhatsApp grupları
          </h2>
          <p className="text-sm text-fog">
            Onlar da böyle büyüyor: mesajdaki davet linkini topla, numarayla
            gruba gir, okuyucu otomatik takibe alır. {waTakip} grup okunuyor.
          </p>
        </div>
        {waTakip > 0 && (
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded-full border border-amber/35 bg-amber/12 px-2.5 py-1 text-amber">
              ★ {waAltinSayi} altın grup
            </span>
            <span className="rounded-full border border-ok/35 bg-ok/12 px-2.5 py-1 text-ok">
              {waYukGetirenSayi} yük getiren
            </span>
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-fog">
              {Math.max(0, waTakip - waYukGetirenSayi)} sessiz / deneme
            </span>
          </div>
        )}
        <WaDavetForm />
        {waDavetler.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/12 px-3 py-2.5 text-sm text-fog">
            Henüz davet yok. Telegram / WhatsApp mesajında{" "}
            <code className="text-paper/80">chat.whatsapp.com</code> düşünce
            buraya düşer.
          </p>
        ) : (
          <div className="space-y-1.5">
            {waDavetler.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/4 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-paper">{d.ad}</div>
                  {d.hasatKaynak && (
                    <div className="truncate text-[11px] text-fog">
                      {d.hasatKaynak}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <a
                    href={d.hedef}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-ok/30 px-2.5 py-1.5 text-xs font-semibold text-ok hover:bg-ok/10"
                  >
                    Gruba gir
                  </a>
                  <AksiyonButonu
                    calistir={kaynakSil.bind(null, d.id)}
                    etiket="Sil"
                    bekleyenEtiket="..."
                    onay="Bu davet silinsin mi?"
                    sinif="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ember/90 hover:bg-ember/10"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section id="facebook" className="kart space-y-4 p-4 sm:p-5 reveal reveal-d3">
        <div>
          <h2 className="font-display text-lg font-bold text-paper">
            Facebook grupları (Hibrit Sıfır Kayıp)
          </h2>
          <p className="text-sm text-fog">
            Her turda önce tüm üye grupların kronolojik ortak akışı tek seferde taranır, ardından altın gruplar sık, diğerleri akıllı rotasyonla okunur. İşe yaramayan gruplardan sistem otomatik çıkar.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <DurumRozeti tamam={fbDurum.tarayiciKurulu} ad="Sunucu tarayıcısı" />
          <DurumRozeti tamam={fbDurum.oturumKayitli && !fbUyariAyar?.deger} ad="Facebook oturumu" />
          {fbOrtakKayit && (
            <a
              href="https://www.facebook.com/groups/feed/?sorting_setting=CHRONOLOGICAL"
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-ok/35 bg-ok/12 px-2.5 py-1 text-ok hover:bg-ok/20"
            >
              Ortak Akış aktif
              {fbOrtakKayit.sonTarama
                ? ` · ${gecenSure(fbOrtakKayit.sonTarama)}`
                : ""}
            </a>
          )}
          <span className="rounded-full border border-amber/35 bg-amber/12 px-2.5 py-1 text-amber">
            ★ {fbAltinSayi} altın
          </span>
          <span className="rounded-full border border-ok/35 bg-ok/12 px-2.5 py-1 text-ok">
            {fbYukGetirenSayi} yük getiren
          </span>
          <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-fog">
            {fbDenemeSayi} deneme
          </span>
          {fbAday.length > 0 && (
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-fog">
              {fbAday.length} katılım/onay sırasında
            </span>
          )}
          {fbDurum.oturumTarihi && (
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-fog">
              son kayıt: {tarihYaz(fbDurum.oturumTarihi)}
            </span>
          )}
        </div>

        {fbUyariAyar?.deger && (
          <p className="rounded-xl border border-ember/35 bg-ember/10 px-3 py-2.5 text-xs text-ember">
            Facebook yeniden giriş doğrulaması istedi ({fbUyariAyar.deger}). Tarayıcıda yedek hesaba girip yeni çerezi aşağıya yapıştırınca okuma kaldığı yerden devam eder.
          </p>
        )}

        <FacebookCerezForm oturumVar={fbDurum.oturumKayitli} />

        {fbKarneli.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-fog">
              Facebook grup karnesi ({fbKarneli.length} aktif grup — en verimliden aşağı)
            </h3>
            {fbKarneli.slice(0, 30).map(({ g, ilan7g, adaySayi, okumaSayi, seviye }) => (
              <div
                key={g.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                  seviye === "ALTIN"
                    ? "border-amber/35 bg-amber/8"
                    : seviye === "AKTIF"
                      ? "border-ok/25 bg-ok/6"
                      : "border-white/10 bg-white/4"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={`https://www.facebook.com/groups/${g.hedef}`}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate text-sm font-semibold text-paper hover:text-amber"
                    >
                      {g.ad}
                    </a>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        seviye === "ALTIN"
                          ? "bg-amber/20 text-amber"
                          : seviye === "AKTIF"
                            ? "bg-ok/20 text-ok"
                            : "bg-white/10 text-fog"
                      }`}
                    >
                      {seviye === "ALTIN"
                        ? "★ Altın"
                        : seviye === "AKTIF"
                          ? "Yük getiriyor"
                          : `Deneme (${okumaSayi} okuma)`}
                    </span>
                    {sessizSet.has(g.id) && (
                      <span className="rounded-full bg-ember/20 px-2 py-0.5 text-[10px] font-bold text-ember">
                        AI sessiz
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-fog">
                    {[
                      ilan7g > 0
                        ? `7g ${ilan7g} ilan`
                        : g.bulunanAdet > 0
                          ? `toplam ${g.bulunanAdet} ilan`
                          : null,
                      adaySayi > 0 ? `${adaySayi} koridor adayı` : null,
                      g.hasatKaynak?.includes("herkese açık") ? "herkese açık" : "üye",
                      g.sonTarama ? `son okuma: ${gecenSure(g.sonTarama)}` : "ilk okuma sırada",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
                <AksiyonButonu
                  calistir={kaynakDurumDegistir.bind(null, g.id)}
                  etiket="Duraklat"
                  bekleyenEtiket="..."
                  sinif="rounded-lg border border-ok/35 px-2.5 py-1.5 text-xs font-semibold text-ok hover:bg-ok/10"
                />
              </div>
            ))}
            {fbKarneli.length > 30 && (
              <p className="text-xs text-fog">…ve {fbKarneli.length - 30} grup daha.</p>
            )}
          </div>
        )}

        {fbElenen.length > 0 && (
          <details className="rounded-xl border border-white/10 bg-white/3 p-3">
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-fog hover:text-paper">
              Otomatik çıkılan / elenen Facebook grupları ({fbElenen.length})
            </summary>
            <p className="mt-1.5 text-xs text-fog">
              Yurt dışı, kamyonet/evden eve veya üst üste taramalarda sıfır koridor yükü çıkaran gruplardan otomatik çıkılır. Yanlışlıkla elenen varsa &ldquo;Tekrar dene&rdquo; ile korumalı listeye alabilirsin.
            </p>
            <div className="mt-2.5 space-y-1.5">
              {fbElenen.slice(0, 30).map((g) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/8 bg-white/4 px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <a
                      href={`https://www.facebook.com/groups/${g.hedef}`}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate text-xs font-semibold text-paper/85 hover:text-amber"
                    >
                      {g.ad}
                    </a>
                    <div className="text-[11px] text-fog">
                      {g.hasatKaynak === "FB çıkıldı" ? "Gruptan çıkıldı · " : "Pasife alındı · "}
                      {g.sonHata ? g.sonHata.slice(0, 120) : "Verimsiz / kullanıcı duraklattı"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <AksiyonButonu
                      calistir={kaynakTakibeAl.bind(null, g.id)}
                      etiket="Tekrar dene"
                      bekleyenEtiket="..."
                      sinif="rounded-lg border border-ok/30 px-2 py-1 text-[11px] font-semibold text-ok hover:bg-ok/10"
                    />
                    <AksiyonButonu
                      calistir={kaynakSil.bind(null, g.id)}
                      etiket="Sil"
                      bekleyenEtiket="..."
                      onay={`${g.ad} kaydı tamamen silinsin mi?`}
                      sinif="rounded-lg px-2 py-1 text-[11px] font-semibold text-ember/90 hover:bg-ember/10"
                    />
                  </div>
                </div>
              ))}
              {fbElenen.length > 30 && (
                <p className="text-xs text-fog">…ve {fbElenen.length - 30} elenen grup daha.</p>
              )}
            </div>
          </details>
        )}
      </section>

      <section className="kart space-y-4 p-4 sm:p-5 reveal reveal-d3">
        <div>
          <h2 className="font-display text-lg font-bold text-paper">
            Diğer yük kaynakları
          </h2>
          <p className="text-sm text-fog">
            İlan siteleri (yuklegel…), AI araması ve bot grupları. Site
            Duraklat/Başlat ile aç-kapa; yeni site kodu{" "}
            <code className="text-paper/80">lib/kaynaklar/siteler/</code> altına
            eklenir.
          </p>
        </div>

        {kaynaklar.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/12 px-3 py-2.5 text-sm text-fog">
            Henüz kaynak yok.
          </p>
        ) : (
          <div className="space-y-2">
            {kaynaklar.map((k) => (
              <div
                key={k.id}
                className="rounded-xl border border-white/10 bg-white/4 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-paper">{k.ad}</div>
                    <div className="truncate text-xs text-fog">
                      {KAYNAK_TUR_ADLARI[k.tur as KaynakTuru] || k.tur} ·{" "}
                      {k.bulunanAdet} ilan
                      {k.sonTarama ? ` · ${tarihYaz(k.sonTarama)}` : " · hiç taranmadı"}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <AksiyonButonu
                      calistir={kaynakDurumDegistir.bind(null, k.id)}
                      etiket={k.aktif ? "Duraklat" : "Başlat"}
                      bekleyenEtiket="..."
                      sinif={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        k.aktif
                          ? "border-ok/35 text-ok hover:bg-ok/10"
                          : "border-white/20 text-fog hover:text-paper"
                      }`}
                    />
                    <AksiyonButonu
                      calistir={kaynakSil.bind(null, k.id)}
                      etiket="Sil"
                      bekleyenEtiket="..."
                      onay={`${k.ad} kaynağı silinsin mi?`}
                      sinif="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ember/90 hover:bg-ember/10"
                    />
                  </div>
                </div>
                {k.sonHata && (
                  <p className="mt-2 rounded-lg border border-ember/25 bg-ember/10 px-2 py-1 text-xs text-ember">
                    {k.sonHata.slice(0, 160)}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-white/8 pt-3">
          <KaynakForm />
        </div>
      </section>

      <section className="kart space-y-3 p-4 sm:p-5 reveal reveal-d4">
        <h2 className="font-display text-lg font-bold text-paper">Engellenen numaralar</h2>
        <p className="text-sm text-fog">
          Sahte / ulaşılamayan numaralar. Bu numaraların ilanları hiçbir hesaba gelmez. İki farklı üye aynı numarayı engellerse buraya kendiliğinden eklenir.
        </p>
        <EngelliNumaralar genel numaralar={[...(await yanlisNumaralar())].reverse().map((n) => ({ n, yazi: numaraGoster(n) }))} />
      </section>

      <section className="kart space-y-3 p-4 sm:p-5 reveal reveal-d4">
        <h2 className="font-display text-lg font-bold text-paper">Hızlı ara</h2>
        <p className="text-sm text-fog">
          Ana ekrandaki Ara butonu bu numarayı açar (eş, ortak, ofis…).
        </p>
        <HizliAraForm baslangic={hizliAra?.deger || ""} />
      </section>

      <section className="kart space-y-3 p-4 sm:p-5 reveal reveal-d5">
        <h2 className="font-display text-lg font-bold text-paper">Excel döküm</h2>
        <p className="text-sm text-fog">
          Seçili ayın yük, gider ve özetini Excel olarak indir.
        </p>
        <a href={`/api/excel?ay=${ay}`} className="btn btn-teal inline-flex">
          Bu ayı Excel indir
        </a>
        <Link href="/raporlar" className="block text-sm text-fog hover:text-amber">
          Başka ay için önce Raporlar&apos;dan ay seç → sonra buraya dön
        </Link>
      </section>

      <section className="kart space-y-3 p-4 sm:p-5 reveal reveal-d6">
        <h2 className="font-display text-lg font-bold text-paper">Yedekle</h2>
        <p className="text-sm text-fog">
          Tüm veritabanı + fiş fotoğrafları tek ZIP. Güvenli bir yere kaydet
          (USB, Drive, WhatsApp Kendine Gönder).
        </p>
        <a href="/api/yedek" className="btn btn-amber inline-flex">
          Yedek ZIP indir
        </a>
      </section>

      <section className="kart-paper space-y-3 p-4 sm:p-5 reveal reveal-d6">
        <h2 className="font-display text-lg font-bold text-paper">Şifre değiştir</h2>
        <SifreDegistirForm />
      </section>

      <section className="kart space-y-3 p-4 sm:p-5 reveal reveal-d6">
        <h2 className="font-display text-lg font-bold text-paper">Oturum</h2>
        <form action={cikisYap}>
          <button type="submit" className="btn btn-ghost">
            Çıkış Yap
          </button>
        </form>
      </section>
    </div>
  );
}

export default async function AyarlarSayfasi(...args: Parameters<typeof AyarlarSayfasiIcerik>) {
  return <AcikKabuk>{await AyarlarSayfasiIcerik(...args)}</AcikKabuk>;
}
