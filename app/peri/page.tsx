import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { aktifBaglam } from "@/lib/baglam";
import KurDugmesi from "@/components/peri/KurDugmesi";
import TamEkran from "@/components/peri/TamEkran";
import FikirIslemleri from "@/components/peri/FikirIslemleri";
import PeriyeSor from "@/components/peri/PeriyeSor";
import PeriBildirim from "@/components/peri/PeriBildirim";
import ProjeDosyasiIste from "@/components/peri/ProjeDosyasiIste";
import { pushAcikAnahtar } from "@/lib/bildirim/push";
import { fikirProjeleri, ilhamFikirleri, ilhamHaftalik, ilhamIstekleri, ilhamProjeleri, ilhamTurlari, projeDosyalari, projeDosyasiOku, type IlhamKategori } from "@/lib/ilham";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "İlham Perisi",
  description: "Projelerimiz için dünyadan ilham",
  manifest: "/peri.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "İlham Perisi" },
  icons: {
    icon: [
      { url: "/peri-192.png", sizes: "192x192", type: "image/png" },
      { url: "/peri-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/peri-apple.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = { themeColor: "#1e1b4b" };

const KAT: Record<IlhamKategori, { ad: string; ikon: string }> = {
  claude: { ad: "Claude / Yapay zekâ", ikon: "🧠" },
  github: { ad: "GitHub", ikon: "🐙" },
  x: { ad: "X", ikon: "𝕏" },
  dunya: { ad: "Dünyadan", ikon: "🌍" },
};

const tarihYaz = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

const cubuk = (n: number, renk: string) => (
  <span className="inline-flex gap-0.5" aria-hidden>
    {[1, 2, 3, 4, 5].map((i) => (
      <span key={i} className="h-1.5 w-3 rounded-full" style={{ background: i <= n ? renk : "rgba(255,255,255,0.15)" }} />
    ))}
  </span>
);

/** Pazar raporundan yalnız "Önce bunu yapalım" kısmı (yoksa ilk 5 satır) — sayfayı itmesin. */
function raporOzeti(m: string): string {
  const d = m.replace(/\*\*/g, "").replace(/^#+\s*/gm, "");
  const i = d.search(/önce bunu yapal/i);
  const parca = i >= 0 ? d.slice(i) : d;
  return parca.split("\n").filter((x) => x.trim()).slice(0, 5).join("\n");
}

function taze(r?: { tarih: string; metin: string }) {
  return r && Date.now() - new Date(r.tarih).getTime() < 8 * 864e5 ? r : null;
}

function sonHaftaSayisi(l: { tarih: string }[]) {
  const sinir = Date.now() - 7 * 864e5;
  return l.filter((f) => new Date(f.tarih).getTime() >= sinir).length;
}

type Sp = { g?: string; p?: string; k?: string; s?: string; o?: string; q?: string; ara?: string; c?: string; sayfa?: string; d?: string };

const SAYFA_BOYU = 10;

export default async function IlhamPerisi({ searchParams }: { searchParams: Promise<Sp> }) {
  // Ara katman (middleware) dışında da: yalnız yönetici
  const b = await aktifBaglam().catch(() => null);
  if (b?.rol !== "admin") redirect("/");
  const sp = await searchParams;
  const [tum, turlar, istekler, haftalik] = await Promise.all([ilhamFikirleri(), ilhamTurlari(), ilhamIstekleri(), ilhamHaftalik()]);
  const sonRapor = taze(haftalik[0]);
  const konuSecili = sp.q ? istekler.find((x) => x.id === sp.q)?.konu ?? null : null;
  const projeler = ilhamProjeleri();
  const projeAd = new Map(projeler.map((p) => [p.anahtar, p]));
  const dosyalar = projeDosyalari();
  const dosyaMetni = sp.g === "dosya" && sp.d ? projeDosyasiOku(sp.d) : null;
  const projelerSekmesi = sp.g === "projeler" || sp.g === "dosya";
  const proje = projeler.find((p) => p.anahtar === sp.p) ?? null;
  const kat = (Object.keys(KAT) as IlhamKategori[]).find((k) => k === sp.k) ?? null;
  const enIyi = sp.s === "iyi";
  const bag = (y: Sp) => {
    const q = new URLSearchParams(Object.entries({ ...y }).filter(([, v]) => v) as [string, string][]);
    return `/peri${q.size ? `?${q}` : ""}`;
  };

  const yapilacak = sp.o === "yap";
  const cevher = sp.c === "1";
  const ara = (sp.ara ?? "").trim().toLocaleLowerCase("tr").slice(0, 80);
  const araUyar = (f: (typeof tum)[number]) =>
    !ara || [f.baslik, f.ne_yapmislar, f.bize_fikir, f.url, ...(f.etiketler ?? []), f.konu ?? ""].join(" ").toLocaleLowerCase("tr").includes(ara);
  const cevherMi = (f: (typeof tum)[number]) => (f.etiketler ?? []).some((e) => e.toLocaleLowerCase("tr").includes("gizli"));
  let liste = tum.filter(
    (f) => (!proje || fikirProjeleri(f).includes(proje.anahtar)) && (!kat || f.kategori === kat) && (yapilacak ? f.oy === "yap" : f.oy !== "begenme") && (!konuSecili || f.konu === konuSecili) && araUyar(f) && (!cevher || cevherMi(f))
  );
  if (enIyi) liste = [...liste].sort((a, b) => b.fayda - a.fayda || a.zorluk - b.zorluk);
  const toplamSayfa = Math.max(1, Math.ceil(liste.length / SAYFA_BOYU));
  const sayfa = Math.min(toplamSayfa, Math.max(1, Number(sp.sayfa) || 1));
  const toplamListe = liste.length;
  liste = liste.slice((sayfa - 1) * SAYFA_BOYU, sayfa * SAYFA_BOYU);
  const sayac = new Map<string, number>();
  for (const f of tum) for (const p of fikirProjeleri(f)) sayac.set(p, (sayac.get(p) ?? 0) + 1);
  const sonTur = turlar[0];
  const hafta = sonHaftaSayisi(tum);

  return (
    // Ayrı uygulama: ana menüyü örten tam ekran kabuk
    <TamEkran arkaPlan="radial-gradient(120% 70% at 50% 0%, #312e81 0%, #1e1b4b 45%, #0b0a24 100%)">
      <div className="mx-auto max-w-3xl px-4 pb-20 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/peri-192.png" alt="" className="h-12 w-12 rounded-2xl shadow-lg" />
            <div>
              <h1 className="text-[1.6rem] font-black leading-none tracking-[-0.02em]">İlham Perisi</h1>
              <p className="mt-1 text-[12.5px] text-[#c7d2fe]">Dünyada neler yapılıyor → bizim projelere ne ekleriz</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PeriBildirim acikAnahtar={pushAcikAnahtar()} />
            <KurDugmesi />
          </div>
        </header>

        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/10 px-2 py-2.5 backdrop-blur">
            <p className="text-[1.4rem] font-black">{tum.length}</p>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#c7d2fe]">toplam fikir</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2 py-2.5 backdrop-blur">
            <p className="text-[1.4rem] font-black">{hafta}</p>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#c7d2fe]">bu hafta</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2 py-2.5 backdrop-blur">
            <p className="text-[1.4rem] font-black">{projeler.filter((p) => p.anahtar !== "genel").length}</p>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#c7d2fe]">projemiz</p>
          </div>
        </div>
        {sonTur && (
          <p className="mt-3 rounded-2xl bg-white/10 px-3 py-2 text-[12.5px] text-[#e0e7ff]">
            🧚 Son tur {tarihYaz(sonTur.tarih)} · {sonTur.hata ? `⚠️ ${sonTur.hata.slice(0, 80)}` : `${sonTur.adet} yeni fikir`} · her 4 saatte bir tarar
          </p>
        )}

        {sonRapor && (
          <section className="mt-4 rounded-[1.3rem] p-4 text-[#1e1b4b] shadow-lg" style={{ background: "linear-gradient(135deg, #fde68a, #fbbf24)" }}>
            <p className="text-[12px] font-black uppercase tracking-[0.16em]">🏆 Haftanın efsaneleri · {tarihYaz(sonRapor.tarih)}</p>
            <div className="mt-2 whitespace-pre-wrap text-[13.5px] leading-relaxed">
              {sp.g === "rapor"
                ? sonRapor.metin.replace(/\*\*/g, "").replace(/^#+\s*/gm, "")
                : raporOzeti(sonRapor.metin)}
            </div>
            <Link href={sp.g === "rapor" ? bag({}) : bag({ g: "rapor" })} className="mt-2 inline-block rounded-full bg-[#1e1b4b] px-3.5 py-1.5 text-[12.5px] font-extrabold text-[#fde68a]">
              {sp.g === "rapor" ? "‹ Kısalt" : "Raporun tamamı →"}
            </Link>
          </section>
        )}
        <form action="/peri" className="mt-4 flex gap-2">
          <input
            name="ara"
            defaultValue={sp.ara ?? ""}
            placeholder="🔍 Peri'nin hafızasında ara: whatsapp, video, satış, maliyet…"
            className="min-w-0 flex-1 rounded-xl bg-white/90 px-3 py-2.5 text-[14px] text-[#1e1b4b] outline-none"
          />
          <button className="shrink-0 rounded-xl bg-white/15 px-4 text-[14px] font-extrabold">Ara</button>
        </form>
        <PeriyeSor />
        {istekler.some((x) => x.tur !== "proje") && (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {istekler.filter((x) => x.tur !== "proje").slice(0, 12).map((x) => (
              <Link
                key={x.id}
                href={x.durum === "bitti" ? bag({ q: konuSecili === x.konu ? undefined : x.id }) : bag({})}
                className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-bold ${konuSecili === x.konu ? "bg-[#fde68a] text-[#1e1b4b]" : "bg-white/10"}`}
              >
                {x.durum === "bitti" ? "✅" : x.durum === "hata" ? "⚠️" : x.durum === "calisiyor" ? "⏳" : "🕐"} {x.konu.slice(0, 40)}
                {x.durum === "bitti" ? ` (${x.adet ?? 0})` : ""}
              </Link>
            ))}
          </div>
        )}

        <nav className="mt-4 flex gap-2">
          <Link href={bag({})} className={`flex-1 rounded-2xl py-2.5 text-center text-[14px] font-extrabold ${!projelerSekmesi ? "bg-white text-[#1e1b4b]" : "bg-white/10 text-white"}`}>
            💡 Fikirler
          </Link>
          <Link href={bag({ g: "projeler" })} className={`flex-1 rounded-2xl py-2.5 text-center text-[14px] font-extrabold ${projelerSekmesi ? "bg-white text-[#1e1b4b]" : "bg-white/10 text-white"}`}>
            🗂️ Projelerim
          </Link>
        </nav>

        {dosyaMetni ? (
          <article className="mt-4 rounded-[1.3rem] border border-white/10 bg-white/[0.07] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={bag({ g: "projeler" })} className="rounded-full bg-white/10 px-3 py-1.5 text-[12.5px] font-bold">
                ‹ Projelerim
              </Link>
              <a href={`https://github.com/Mchtervo/ilham-perisi-hafiza/blob/main/proje-dosyalari/${sp.d}/DOSYA.md`} target="_blank" rel="noopener noreferrer" className="text-[12.5px] font-bold text-[#fde68a]">
                GitHub&apos;da aç ↗
              </a>
            </div>
            <div className="mt-3 whitespace-pre-wrap text-[14px] leading-relaxed text-[#eef2ff]">{dosyaMetni}</div>
          </article>
        ) : projelerSekmesi ? (
          <>
          <ProjeDosyasiIste />
          {(dosyalar.length > 0 || istekler.some((x) => x.tur === "proje")) && (
            <section className="mt-4">
              <h2 className="text-[15px] font-extrabold">🏗️ Proje dosyaları</h2>
              <ul className="mt-2 space-y-2">
                {istekler
                  .filter((x) => x.tur === "proje" && x.durum !== "bitti")
                  .map((x) => (
                    <li key={x.id} className="rounded-2xl bg-white/[0.07] px-3 py-2.5 text-[13.5px]">
                      {x.durum === "hata" ? "⚠️ Olmadı, tekrar dene: " : "⏳ Hazırlanıyor: "}
                      {x.konu.slice(0, 90)}
                    </li>
                  ))}
                {dosyalar.map((d) => (
                  <li key={d.slug}>
                    <Link href={bag({ g: "dosya", d: d.slug })} className="block rounded-2xl bg-[#14b8a6]/15 px-3 py-2.5 text-[14px] font-bold">
                      📁 {d.baslik} <span className="text-[12px] font-normal text-[#a5b4fc]">· {tarihYaz(d.tarih)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <ul className="mt-4 space-y-3">
            {projeler.map((p) => (
              <li key={p.anahtar} className="rounded-[1.3rem] border border-white/10 bg-white/[0.07] p-4 backdrop-blur">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[18px] font-extrabold">
                      <span className="mr-1.5">{p.ikon}</span>
                      {p.ad}
                    </p>
                    <p className="mt-1 text-[13.5px] text-[#c7d2fe]">{p.ozet}</p>
                  </div>
                  <span className="shrink-0 rounded-full px-3 py-1 text-[13px] font-black" style={{ background: p.renk }}>
                    {sayac.get(p.anahtar) ?? 0}
                  </span>
                </div>
                {p.ozellikler.length > 0 && (
                  <ul className="mt-2.5 flex flex-wrap gap-1.5">
                    {p.ozellikler.map((o) => (
                      <li key={o} className="rounded-full bg-white/10 px-2.5 py-1 text-[11.5px] text-[#e0e7ff]">
                        {o}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-[12px] text-[#a5b4fc]">Dertler: {p.dertler.join(" · ")}</p>
                <Link href={bag({ p: p.anahtar })} className="mt-3 inline-block rounded-full bg-[#fde68a] px-3.5 py-1.5 text-[13px] font-extrabold text-[#1e1b4b]">
                  Bu projeye gelen fikirler →
                </Link>
              </li>
            ))}
          </ul>
          </>
        ) : (
          <>
            <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
              <Link href={bag({ k: kat ?? undefined, s: sp.s })} className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-bold ${!proje ? "bg-[#fde68a] text-[#1e1b4b]" : "bg-white/10"}`}>
                Tüm projeler
              </Link>
              {projeler.map((p) => (
                <Link
                  key={p.anahtar}
                  href={bag({ p: p.anahtar, k: kat ?? undefined, s: sp.s })}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-bold ${proje?.anahtar === p.anahtar ? "text-white" : "bg-white/10"}`}
                  style={proje?.anahtar === p.anahtar ? { background: p.renk } : undefined}
                >
                  {p.ikon} {p.ad.split(" (")[0]} <span className="opacity-70">{sayac.get(p.anahtar) ?? 0}</span>
                </Link>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link href={bag({ p: proje?.anahtar, s: sp.s })} className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${!kat ? "bg-white/25" : "bg-white/10"}`}>
                Her kaynak
              </Link>
              {(Object.keys(KAT) as IlhamKategori[]).map((k) => (
                <Link key={k} href={bag({ p: proje?.anahtar, k, s: sp.s })} className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${kat === k ? "bg-white/25" : "bg-white/10"}`}>
                  {KAT[k].ikon} {KAT[k].ad}
                </Link>
              ))}
              <Link href={bag({ p: proje?.anahtar, k: kat ?? undefined, s: sp.s, c: cevher ? undefined : "1" })} className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${cevher ? "bg-[#a855f7]" : "bg-white/10"}`}>
                💎 Gizli cevherler ({tum.filter(cevherMi).length})
              </Link>
              <Link href={bag({ p: proje?.anahtar, k: kat ?? undefined, s: sp.s, o: yapilacak ? undefined : "yap" })} className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${yapilacak ? "bg-[#f59e0b]" : "bg-white/10"}`}>
                🚀 Yapılacaklar ({tum.filter((f) => f.oy === "yap").length})
              </Link>
              <Link href={bag({ p: proje?.anahtar, k: kat ?? undefined, s: enIyi ? undefined : "iyi" })} className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${enIyi ? "bg-[#f59e0b]" : "bg-white/10"}`}>
                ⭐ En faydalılar önce
              </Link>
            </div>

            {liste.length === 0 ? (
              <p className="mt-6 rounded-2xl bg-white/10 p-5 text-[14px]">Bu seçimde henüz fikir yok. Peri 4 saatte bir yeni şeyler getiriyor 🧚</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {liste.map((f) => (
                  <li key={f.id} className="rounded-[1.3rem] border border-white/10 bg-white/[0.07] p-4 backdrop-blur">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {fikirProjeleri(f).map((pa) => {
                        const p = projeAd.get(pa);
                        return (
                          <span key={pa} className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold" style={{ background: p?.renk ?? "#6b7280" }}>
                            {p?.ikon} {p?.ad.split(" (")[0] ?? pa}
                          </span>
                        );
                      })}
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold">
                        {KAT[f.kategori].ikon} {KAT[f.kategori].ad}
                      </span>
                      <span className="ml-auto text-[11px] text-[#a5b4fc]">{tarihYaz(f.tarih)}</span>
                    </div>
                    {f.gorsel && (
                      <a href={f.url} target="_blank" rel="noopener noreferrer" className="mt-2.5 block overflow-hidden rounded-xl bg-black/30">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={f.gorsel} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-64 w-full object-cover" />
                      </a>
                    )}
                    <h2 className="mt-2 text-[17px] font-extrabold leading-snug">{f.baslik}</h2>
                    {f.firsat && <p className="mt-1 mr-1.5 inline-block rounded-full bg-[#16a34a]/30 px-2.5 py-0.5 text-[12px] font-extrabold text-[#bbf7d0]">🇹🇷 {f.firsat} — fırsat</p>}
                    {f.etki && <p className="mt-1 inline-block rounded-full bg-[#f43f5e]/25 px-2.5 py-0.5 text-[12px] font-extrabold text-[#fecdd3]">🔥 {f.etki}</p>}
                    {f.ne_yapmislar && (
                      <p className="mt-1.5 text-[13.5px] text-[#e0e7ff]">
                        <b className="text-white">Ne yapmışlar:</b> {f.ne_yapmislar}
                      </p>
                    )}
                    {f.nasil_yapilmis && (
                      <p className="mt-1.5 rounded-xl bg-white/[0.08] px-3 py-2 text-[13.5px] text-[#e0e7ff]">
                        <b className="text-white">🧩 Nasıl yapılmış:</b> {f.nasil_yapilmis}
                      </p>
                    )}
                    <p className="mt-2 rounded-xl bg-[#fde68a] px-3 py-2 text-[14px] text-[#422006]">
                      <b>💡 Biz ne yaparız:</b> {f.bize_fikir}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] font-semibold text-[#c7d2fe]">
                      <span className="flex items-center gap-1.5">Fayda {cubuk(f.fayda, "#4ade80")}</span>
                      <span className="flex items-center gap-1.5">Zorluk {cubuk(f.zorluk, "#f87171")}</span>
                      {f.etiketler.map((e) => (
                        <span key={e} className="text-[#a5b4fc]">
                          #{e}
                        </span>
                      ))}
                    </div>
                    {f.nasil && f.nasil.length > 0 && (
                      <div className="mt-2 rounded-xl bg-white/[0.06] px-3 py-2 text-[13px] text-[#e0e7ff]">
                        <p className="font-extrabold text-white">🛠️ Nasıl yaparız{f.sure ? ` · ⏱️ ${f.sure}` : ""}</p>
                        <ol className="mt-1.5 list-decimal space-y-1 pl-5">
                          {f.nasil.map((a) => (
                            <li key={a}>{a}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                    <a href={f.url} target="_blank" rel="noopener noreferrer" className="mt-2.5 inline-block text-[13px] font-bold text-[#fde68a]">
                      Kaynağa git ↗
                    </a>
                    {f.paylasim && (
                      <a href={f.paylasim} target="_blank" rel="noopener noreferrer" className="ml-4 mt-2.5 inline-block text-[13px] font-bold text-[#a5b4fc]">
                        {/threads\./.test(f.paylasim) ? "🧵 Threads'te görüldü ↗" : "𝕏 X'te görüldü ↗"}
                      </a>
                    )}
                    <FikirIslemleri
                      id={f.id}
                      oy={f.oy ?? null}
                      isEmri={[
                        `İlham Perisi'nden bir fikir: "${f.baslik}"`,
                        `Kaynak: ${f.url}`,
                        `Ne yapmışlar: ${f.ne_yapmislar}`,
                        `Bizim için fikir: ${f.bize_fikir}`,
                        f.nasil?.length ? `Önerilen adımlar:\n${f.nasil.map((a, i) => `${i + 1}. ${a}`).join("\n")}` : "",
                        `Hangi proje: ${fikirProjeleri(f).map((pa) => projeAd.get(pa)?.ad ?? pa).join(", ")}`,
                        "Önce kaynağı incele, bizim projeye nasıl uyarlanacağını kısaca planla, sonra uygula ve gerçek akışla test et.",
                      ]
                        .filter(Boolean)
                        .join("\n")}
                    />
                  </li>
                ))}
              </ul>
            )}
            {toplamSayfa > 1 && (
              <nav className="mt-5 flex flex-wrap items-center justify-center gap-1.5" aria-label="Sayfalar">
                {sayfa > 1 && (
                  <Link href={bag({ ...sp, sayfa: String(sayfa - 1) })} className="rounded-xl bg-white/10 px-3 py-2 text-[13.5px] font-extrabold">
                    ‹ Önceki
                  </Link>
                )}
                {Array.from({ length: toplamSayfa }, (_, i) => i + 1)
                  .filter((n) => n === 1 || n === toplamSayfa || Math.abs(n - sayfa) <= 2)
                  .map((n, i, d) => (
                    <span key={n} className="flex items-center gap-1.5">
                      {i > 0 && n - d[i - 1] > 1 && <span className="px-1 text-[#a5b4fc]">…</span>}
                      <Link
                        href={bag({ ...sp, sayfa: String(n) })}
                        className={`min-w-9 rounded-xl px-3 py-2 text-center text-[13.5px] font-extrabold ${n === sayfa ? "bg-[#fde68a] text-[#1e1b4b]" : "bg-white/10"}`}
                      >
                        {n}
                      </Link>
                    </span>
                  ))}
                {sayfa < toplamSayfa && (
                  <Link href={bag({ ...sp, sayfa: String(sayfa + 1) })} className="rounded-xl bg-white/10 px-3 py-2 text-[13.5px] font-extrabold">
                    Sonraki ›
                  </Link>
                )}
                <span className="w-full pt-1 text-center text-[12px] text-[#a5b4fc]">
                  {toplamListe} fikir · sayfa {sayfa}/{toplamSayfa}
                </span>
              </nav>
            )}
          </>
        )}
      </div>
    </TamEkran>
  );
}
