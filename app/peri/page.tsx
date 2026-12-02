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
import {
  fikirProjeleri,
  ilhamFikirleri,
  ilhamHaftalik,
  ilhamIstekleri,
  ilhamProjeleri,
  ilhamTurlari,
  projeDosyalari,
  projeDosyasiOku,
  type IlhamFikir,
  type IlhamKategori,
  type IlhamProje,
} from "@/lib/ilham";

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

export const viewport: Viewport = { themeColor: "#0a1146" };

const KAT: Record<IlhamKategori, { ad: string; ikon: string }> = {
  claude: { ad: "Yapay zekâ", ikon: "🧠" },
  github: { ad: "GitHub", ikon: "🐙" },
  x: { ad: "Sosyal medya", ikon: "𝕏" },
  dunya: { ad: "Dünyadan", ikon: "🌍" },
};

const SEKMELER = [
  { kod: "akis", ad: "Akış", ikon: "💡" },
  { kod: "firsat", ad: "Fırsatlar", ikon: "⭐" },
  { kod: "proje", ad: "Projeler", ikon: "🗂️" },
  { kod: "sor", ad: "Ara & Sor", ikon: "🔎" },
] as const;
type Sekme = (typeof SEKMELER)[number]["kod"];

const SAYFA_BOYU = 10;

/** "Hangi yapay zekâ" süzgeci: fikrin metninde geçen model / firma adlarından bulunur. */
const MODELLER = [
  { kod: "claude", ad: "Claude", ikon: "🟠", kalip: /(claude|anthropic|opus|sonnet|haiku|fable)/i },
  { kod: "openai", ad: "ChatGPT / OpenAI", ikon: "🟢", kalip: /(gpt|chatgpt|openai|sora|codex)/i },
  { kod: "gemini", ad: "Gemini / Google", ikon: "🔵", kalip: /(gemini|google|deepmind|veo|nano banana|imagen)/i },
  { kod: "grok", ad: "Grok", ikon: "⚫", kalip: /(grok|xai)/i },
  { kod: "cin", ad: "DeepSeek / Qwen / Kimi", ikon: "🔴", kalip: /(deepseek|qwen|kimi|glm|minimax|hailuo|seedance|kling)/i },
  { kod: "acik", ad: "Açık kaynak", ikon: "🟣", kalip: /(open[- ]?source|açık kaynak|llama|mistral|ollama|gemma|hugging ?face)/i },
  { kod: "video", ad: "Video & görsel", ikon: "🎬", kalip: /(video|görsel|image|midjourney|flux|runway|kling|veo|sora|higgsfield|comfyui|remotion|avatar)/i },
] as const;
const modelMetni = (f: IlhamFikir) => `${f.baslik} ${f.ne_yapmislar} ${f.nasil_yapilmis ?? ""} ${(f.etiketler ?? []).join(" ")}`;

const tarihYaz = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

const temizMd = (m: string) => m.replace(/\*\*/g, "").replace(/^#+\s*/gm, "");

function sonHaftaSayisi(l: { tarih: string }[]) {
  const sinir = Date.now() - 7 * 864e5;
  return l.filter((f) => new Date(f.tarih).getTime() >= sinir).length;
}

function tazeRapor(r?: { tarih: string; metin: string }) {
  return r && Date.now() - new Date(r.tarih).getTime() < 8 * 864e5 ? r : null;
}

const bombaMi = (f: IlhamFikir) => Boolean(f.firsat) || (f.etiketler ?? []).some((e) => /bomba/i.test(e));
const cevherMi = (f: IlhamFikir) => (f.etiketler ?? []).some((e) => /gizli/i.test(e));

type Sp = { s?: string; p?: string; k?: string; f?: string; o?: string; q?: string; ara?: string; sayfa?: string; d?: string; t?: string; g?: string; m?: string };

function Puan({ n, renk }: { n: number; renk: string }) {
  return (
    <span className="inline-flex gap-0.5" aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="h-1.5 w-2.5 rounded-full" style={{ background: i <= n ? renk : "#e5e7eb" }} />
      ))}
    </span>
  );
}

function Rozetler({ f, projeAd }: { f: IlhamFikir; projeAd: Map<string, IlhamProje> }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {fikirProjeleri(f)
        .slice(0, 2)
        .map((pa) => {
          const p = projeAd.get(pa);
          return (
            <span key={pa} className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: p?.renk ?? "#6b7280" }}>
              {p?.ikon} {p?.ad.split(" (")[0].split(" / ")[0] ?? pa}
            </span>
          );
        })}
      {f.firsat && <span className="rounded-full bg-[#dcfce7] px-2 py-0.5 text-[11px] font-bold text-[#166534]">🇹🇷 {f.firsat}</span>}
      {f.etki && <span className="rounded-full bg-[#ffe4e6] px-2 py-0.5 text-[11px] font-bold text-[#9f1239]">🔥 {f.etki.slice(0, 32)}</span>}
    </div>
  );
}

export default async function IlhamPerisi({ searchParams }: { searchParams: Promise<Sp> }) {
  const b = await aktifBaglam().catch(() => null);
  if (b?.rol !== "admin") redirect("/");
  const sp = await searchParams;
  // Eski adresler: g=projeler / g=dosya / g=rapor
  const sekme: Sekme = (sp.g === "projeler" || sp.g === "dosya" ? "proje" : sp.g === "rapor" ? "sor" : (SEKMELER.find((x) => x.kod === sp.s)?.kod ?? "akis")) as Sekme;

  const [tum, turlar, istekler, haftalik] = await Promise.all([ilhamFikirleri(), ilhamTurlari(), ilhamIstekleri(), ilhamHaftalik()]);
  const projeler = ilhamProjeleri();
  const projeAd = new Map(projeler.map((p) => [p.anahtar, p]));
  const dosyalar = projeDosyalari();
  const sonTur = turlar[0];
  const rapor = tazeRapor(haftalik[0]);
  const bag = (y: Sp) => {
    const q = new URLSearchParams(Object.entries(y).filter(([, v]) => v) as [string, string][]);
    return `/peri${q.size ? `?${q}` : ""}`;
  };

  // ---------- Fikir ayrıntı sayfası ----------
  const acik = sp.f ? tum.find((x) => x.id === sp.f) : null;
  const dosyaMetni = sp.d ? projeDosyasiOku(sp.d) : null;

  // ---------- Liste süzgeci ----------
  const proje = projeler.find((p) => p.anahtar === sp.p) ?? null;
  const kat = (Object.keys(KAT) as IlhamKategori[]).find((k) => k === sp.k) ?? null;
  const ara = (sp.ara ?? "").trim().toLocaleLowerCase("tr").slice(0, 80);
  const konuSecili = sp.q ? (istekler.find((x) => x.id === sp.q)?.konu ?? null) : null;
  const firsatTuru = sp.t === "cevher" ? "cevher" : sp.t === "yap" ? "yap" : "bomba";

  let liste = tum.filter((f) => f.oy !== "begenme");
  const model = MODELLER.find((x) => x.kod === sp.m) ?? null;
  if (sekme === "akis")
    liste = liste.filter((f) => (!proje || fikirProjeleri(f).includes(proje.anahtar)) && (!kat || f.kategori === kat) && (!model || model.kalip.test(modelMetni(f))));
  if (sekme === "firsat") liste = tum.filter((f) => (firsatTuru === "yap" ? f.oy === "yap" : firsatTuru === "cevher" ? cevherMi(f) : bombaMi(f)));
  if (sekme === "sor")
    liste = ara || konuSecili
      ? liste.filter(
          (f) =>
            (!konuSecili || f.konu === konuSecili) &&
            (!ara || [f.baslik, f.ne_yapmislar, f.bize_fikir, f.nasil_yapilmis ?? "", f.sektor ?? "", ...(f.etiketler ?? [])].join(" ").toLocaleLowerCase("tr").includes(ara))
        )
      : [];
  if (sp.o === "iyi") liste = [...liste].sort((a, c) => c.fayda - a.fayda || a.zorluk - c.zorluk);
  const toplam = liste.length;
  const toplamSayfa = Math.max(1, Math.ceil(toplam / SAYFA_BOYU));
  const sayfa = Math.min(toplamSayfa, Math.max(1, Number(sp.sayfa) || 1));
  const goster = liste.slice((sayfa - 1) * SAYFA_BOYU, sayfa * SAYFA_BOYU);
  const sayac = new Map<string, number>();
  for (const f of tum) for (const p of fikirProjeleri(f)) sayac.set(p, (sayac.get(p) ?? 0) + 1);

  const kartlar = (
    <>
      {goster.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-white p-5 text-center text-[14px] text-[#6b7290] shadow-[0_8px_24px_-16px_rgba(28,38,110,0.35)]">
          {sekme === "sor" ? "Aramak için yukarıya yaz ya da Peri'ye bir konu sor." : "Bu seçimde henüz fikir yok. Peri her saat yenilerini getiriyor 🧚"}
        </p>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {goster.map((f) => (
            <li key={f.id}>
              <Link href={bag({ ...sp, f: f.id })} className="flex h-full flex-col overflow-hidden rounded-[1.3rem] bg-white shadow-[0_12px_32px_-20px_rgba(28,38,110,0.45)] transition active:scale-[0.99]">
                {f.gorsel ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.gorsel} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-[1.91/1] w-full bg-[#eef1fd] object-cover" />
                ) : (
                  <div className="flex aspect-[1.91/1] w-full items-center justify-center bg-gradient-to-br from-[#eef1fd] to-[#fde68a]/40 text-[2.2rem]">{KAT[f.kategori].ikon}</div>
                )}
                <div className="flex flex-1 flex-col p-3.5">
                  <Rozetler f={f} projeAd={projeAd} />
                  <h3 className="mt-1.5 line-clamp-2 text-[15.5px] font-extrabold leading-snug text-[#0e1534]">{f.baslik}</h3>
                  <p className="mt-1 line-clamp-3 text-[13px] leading-snug text-[#3b4262]">💡 {f.bize_fikir}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-2.5 text-[11.5px] font-semibold text-[#6b7290]">
                    <span className="flex items-center gap-1.5">
                      Fayda <Puan n={f.fayda} renk="#16a34a" />
                    </span>
                    <span>{f.oy === "yap" ? "🚀 " : f.oy === "begen" ? "👍 " : ""}{tarihYaz(f.tarih)}</span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {toplamSayfa > 1 && (
        <nav className="mt-4 flex flex-wrap items-center justify-center gap-1.5" aria-label="Sayfalar">
          {sayfa > 1 && (
            <Link href={bag({ ...sp, sayfa: String(sayfa - 1) })} className="rounded-xl bg-white px-3 py-2 text-[13px] font-bold text-[#3730a3] shadow-sm">
              ‹
            </Link>
          )}
          {Array.from({ length: toplamSayfa }, (_, i) => i + 1)
            .filter((n) => n === 1 || n === toplamSayfa || Math.abs(n - sayfa) <= 1)
            .map((n, i, d) => (
              <span key={n} className="flex items-center gap-1.5">
                {i > 0 && n - d[i - 1] > 1 && <span className="text-[#9aa0b8]">…</span>}
                <Link
                  href={bag({ ...sp, sayfa: String(n) })}
                  className={`min-w-9 rounded-xl px-3 py-2 text-center text-[13px] font-extrabold shadow-sm ${n === sayfa ? "bg-[#4f46e5] text-white" : "bg-white text-[#3730a3]"}`}
                >
                  {n}
                </Link>
              </span>
            ))}
          {sayfa < toplamSayfa && (
            <Link href={bag({ ...sp, sayfa: String(sayfa + 1) })} className="rounded-xl bg-white px-3 py-2 text-[13px] font-bold text-[#3730a3] shadow-sm">
              ›
            </Link>
          )}
          <span className="w-full text-center text-[11.5px] text-[#6b7290]">
            {toplam} fikir · sayfa {sayfa}/{toplamSayfa}
          </span>
        </nav>
      )}
    </>
  );

  const cip = (aktif: boolean, href: string, yazi: React.ReactNode, renk?: string) => (
    <Link
      href={href}
      className={`shrink-0 rounded-full px-3 py-1.5 text-[12.5px] font-bold ${aktif ? "text-white shadow-sm" : "bg-white text-[#3b4262] shadow-sm"}`}
      style={aktif ? { background: renk ?? "#4f46e5" } : undefined}
    >
      {yazi}
    </Link>
  );

  return (
    <TamEkran arkaPlan="#f3f5fc" metinRenk="#0e1534">
      {/* Başlık: Nakliye'deki gibi lacivert, aşağısı açık */}
      <header className="rounded-b-[2rem] bg-[#0a1146] px-4 pb-5 pt-[max(1rem,env(safe-area-inset-top))] text-white" style={{ background: "linear-gradient(160deg, #0a1146 0%, #1e1b4b 60%, #3730a3 100%)" }}>
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <Link href="/peri" className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/peri-192.png" alt="" className="h-10 w-10 rounded-xl" />
            <span>
              <span className="block text-[1.25rem] font-black leading-none tracking-[-0.02em]">İlham Perisi</span>
              <span className="text-[11.5px] text-[#c7d2fe]">
                {tum.length} fikir · bu hafta {sonHaftaSayisi(tum)}
                {sonTur ? ` · son tur ${tarihYaz(sonTur.tarih).split(" ").pop()}` : ""}
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <PeriBildirim acikAnahtar={pushAcikAnahtar()} />
          </div>
        </div>
        <div className="mx-auto mt-3 max-w-3xl">
          <KurDugmesi />
        </div>
      </header>

      {/* Sekmeler */}
      <nav className="sticky top-0 z-10 bg-[#f3f5fc]/95 px-4 pb-2 pt-3 backdrop-blur">
        <div className="mx-auto grid max-w-3xl grid-cols-4 gap-1 rounded-2xl bg-white p-1 shadow-[0_8px_24px_-18px_rgba(28,38,110,0.5)]">
          {SEKMELER.map((x) => (
            <Link
              key={x.kod}
              href={bag({ s: x.kod })}
              className={`rounded-xl px-1 py-2 text-center text-[12.5px] font-extrabold ${sekme === x.kod && !acik && !dosyaMetni ? "bg-[#4f46e5] text-white" : "text-[#3b4262]"}`}
            >
              <span className="block text-[16px] leading-none">{x.ikon}</span>
              {x.ad}
            </Link>
          ))}
        </div>
      </nav>

      <main className="mx-auto max-w-3xl px-4 pb-24">
        {acik ? (
          /* ---------------- Fikir ayrıntısı ---------------- */
          <article className="mt-2 overflow-hidden rounded-[1.5rem] bg-white shadow-[0_18px_40px_-22px_rgba(28,38,110,0.45)]">
            {acik.gorsel && (
              <a href={acik.url} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={acik.gorsel} alt="" referrerPolicy="no-referrer" className="max-h-80 w-full bg-[#eef1fd] object-cover" />
              </a>
            )}
            <div className="p-4">
              <Link href={bag({ ...sp, f: undefined })} className="text-[12.5px] font-bold text-[#4f46e5]">
                ‹ Listeye dön
              </Link>
              <div className="mt-2">
                <Rozetler f={acik} projeAd={projeAd} />
              </div>
              <h2 className="mt-2 text-[1.35rem] font-black leading-tight text-[#0e1534]">{acik.baslik}</h2>
              <p className="mt-1 text-[12px] text-[#6b7290]">
                {KAT[acik.kategori].ikon} {KAT[acik.kategori].ad} · {tarihYaz(acik.tarih)}
                {acik.sektor ? ` · ${acik.sektor}` : ""}
              </p>
              <div className="mt-3 flex gap-5 text-[12px] font-semibold text-[#3b4262]">
                <span className="flex items-center gap-1.5">
                  Fayda <Puan n={acik.fayda} renk="#16a34a" />
                </span>
                <span className="flex items-center gap-1.5">
                  Zorluk <Puan n={acik.zorluk} renk="#dc2626" />
                </span>
                {acik.sure && <span>⏱️ {acik.sure}</span>}
              </div>

              <section className="mt-4 rounded-2xl bg-[#fff7d6] p-3.5">
                <p className="text-[12px] font-black uppercase tracking-wider text-[#92400e]">💡 Biz ne yaparız</p>
                <p className="mt-1 text-[14.5px] leading-relaxed text-[#422006]">{acik.bize_fikir}</p>
              </section>
              {acik.ne_yapmislar && (
                <section className="mt-3">
                  <p className="text-[12px] font-black uppercase tracking-wider text-[#6b7290]">Ne yapmışlar</p>
                  <p className="mt-1 text-[14px] leading-relaxed text-[#1f2544]">{acik.ne_yapmislar}</p>
                </section>
              )}
              {acik.nasil_yapilmis && (
                <section className="mt-3 rounded-2xl bg-[#eef1fd] p-3.5">
                  <p className="text-[12px] font-black uppercase tracking-wider text-[#3730a3]">🧩 Nasıl yapılmış</p>
                  <p className="mt-1 text-[14px] leading-relaxed text-[#1f2544]">{acik.nasil_yapilmis}</p>
                </section>
              )}
              {acik.nasil && acik.nasil.length > 0 && (
                <section className="mt-3">
                  <p className="text-[12px] font-black uppercase tracking-wider text-[#6b7290]">🛠️ Adım adım</p>
                  <ol className="mt-1 list-decimal space-y-1 pl-5 text-[14px] leading-relaxed text-[#1f2544]">
                    {acik.nasil.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ol>
                </section>
              )}
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] font-bold">
                <a href={acik.url} target="_blank" rel="noopener noreferrer" className="text-[#4f46e5]">
                  Kaynağa git ↗
                </a>
                {acik.paylasim && (
                  <a href={acik.paylasim} target="_blank" rel="noopener noreferrer" className="text-[#6b7290]">
                    {/threads\./.test(acik.paylasim) ? "🧵 Threads'te görüldü ↗" : "𝕏 X'te görüldü ↗"}
                  </a>
                )}
              </div>
              <FikirIslemleri
                id={acik.id}
                oy={acik.oy ?? null}
                isEmri={[
                  `İlham Perisi'nden bir fikir: "${acik.baslik}"`,
                  `Kaynak: ${acik.url}`,
                  `Ne yapmışlar: ${acik.ne_yapmislar}`,
                  acik.nasil_yapilmis ? `Nasıl yapılmış: ${acik.nasil_yapilmis}` : "",
                  `Bizim için fikir: ${acik.bize_fikir}`,
                  acik.nasil?.length ? `Önerilen adımlar:\n${acik.nasil.map((a, i) => `${i + 1}. ${a}`).join("\n")}` : "",
                  `Hangi proje: ${fikirProjeleri(acik).map((pa) => projeAd.get(pa)?.ad ?? pa).join(", ")}`,
                  "Önce kaynağı incele, bizim projeye nasıl uyarlanacağını kısaca planla, sonra uygula ve gerçek akışla test et.",
                ]
                  .filter(Boolean)
                  .join("\n")}
              />
            </div>
          </article>
        ) : dosyaMetni ? (
          /* ---------------- Proje dosyası ---------------- */
          <article className="mt-2 rounded-[1.5rem] bg-white p-4 shadow-[0_18px_40px_-22px_rgba(28,38,110,0.45)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={bag({ s: "proje" })} className="text-[12.5px] font-bold text-[#4f46e5]">
                ‹ Projeler
              </Link>
              <a href={`https://github.com/Mchtervo/ilham-perisi-hafiza/blob/main/proje-dosyalari/${sp.d}/DOSYA.md`} target="_blank" rel="noopener noreferrer" className="text-[12.5px] font-bold text-[#6b7290]">
                GitHub&apos;da aç ↗
              </a>
            </div>
            <div className="mt-3 whitespace-pre-wrap text-[14px] leading-relaxed text-[#1f2544]">{temizMd(dosyaMetni)}</div>
          </article>
        ) : sekme === "akis" ? (
          /* ---------------- Akış ---------------- */
          <>
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 pt-1 [scrollbar-width:none]">
              {cip(!proje, bag({ s: "akis", k: kat ?? undefined, o: sp.o }), "Hepsi")}
              {projeler.map((p) =>
                cip(
                  proje?.anahtar === p.anahtar,
                  bag({ s: "akis", p: p.anahtar, k: kat ?? undefined, o: sp.o }),
                  <>
                    {p.ikon} {p.ad.split(" (")[0].split(" / ")[0]} <span className="opacity-60">{sayac.get(p.anahtar) ?? 0}</span>
                  </>,
                  p.renk
                )
              )}
            </div>
            <div className="-mx-4 mt-1.5 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
              <span className="shrink-0 text-[11.5px] font-black uppercase tracking-wider text-[#6b7290]">🤖 Yapay zekâ</span>
              {MODELLER.map((x) =>
                cip(
                  model?.kod === x.kod,
                  bag({ s: "akis", p: proje?.anahtar, k: kat ?? undefined, o: sp.o, m: model?.kod === x.kod ? undefined : x.kod }),
                  <>
                    {x.ikon} {x.ad} <span className="opacity-60">{tum.filter((f) => x.kalip.test(modelMetni(f))).length}</span>
                  </>,
                  "#0e1534"
                )
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {(Object.keys(KAT) as IlhamKategori[]).map((k) => cip(kat === k, bag({ s: "akis", p: proje?.anahtar, k: kat === k ? undefined : k, o: sp.o, m: model?.kod }), `${KAT[k].ikon} ${KAT[k].ad}`, "#0e1534"))}
              {cip(sp.o === "iyi", bag({ s: "akis", p: proje?.anahtar, k: kat ?? undefined, o: sp.o === "iyi" ? undefined : "iyi", m: model?.kod }), "⭐ En faydalı önce", "#f59e0b")}
            </div>
            {kartlar}
          </>
        ) : sekme === "firsat" ? (
          /* ---------------- Fırsatlar ---------------- */
          <>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {cip(firsatTuru === "bomba", bag({ s: "firsat", t: "bomba" }), `💣 Bomba fırsatlar (${tum.filter(bombaMi).length})`, "#dc2626")}
              {cip(firsatTuru === "cevher", bag({ s: "firsat", t: "cevher" }), `💎 Gizli cevherler (${tum.filter(cevherMi).length})`, "#7c3aed")}
              {cip(firsatTuru === "yap", bag({ s: "firsat", t: "yap" }), `🚀 Yapılacaklar (${tum.filter((f) => f.oy === "yap").length})`, "#f59e0b")}
            </div>
            {kartlar}
          </>
        ) : sekme === "proje" ? (
          /* ---------------- Projeler ---------------- */
          <>
            <ProjeDosyasiIste />
            {(dosyalar.length > 0 || istekler.some((x) => x.tur === "proje")) && (
              <section className="mt-4">
                <h2 className="text-[15px] font-black text-[#0e1534]">📁 Proje dosyaları</h2>
                <ul className="mt-2 space-y-2">
                  {istekler
                    .filter((x) => x.tur === "proje" && x.durum !== "bitti")
                    .map((x) => (
                      <li key={x.id} className="rounded-2xl bg-white px-3.5 py-3 text-[13.5px] text-[#3b4262] shadow-sm">
                        {x.durum === "hata" ? "⚠️ Olmadı, tekrar dene: " : "⏳ Hazırlanıyor: "}
                        {x.konu.slice(0, 90)}
                      </li>
                    ))}
                  {dosyalar.map((d) => (
                    <li key={d.slug}>
                      <Link href={bag({ s: "proje", d: d.slug })} className="flex items-center justify-between gap-2 rounded-2xl bg-white px-3.5 py-3 shadow-sm">
                        <span className="text-[14px] font-extrabold text-[#0e1534]">📁 {d.baslik}</span>
                        <span className="shrink-0 text-[11.5px] text-[#6b7290]">{tarihYaz(d.tarih)} ›</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <h2 className="mt-5 text-[15px] font-black text-[#0e1534]">🗂️ Projelerim</h2>
            <ul className="mt-2 grid gap-2.5 sm:grid-cols-2">
              {projeler.map((p) => (
                <li key={p.anahtar}>
                  <Link href={bag({ s: "akis", p: p.anahtar })} className="block h-full rounded-[1.2rem] bg-white p-3.5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15px] font-extrabold text-[#0e1534]">
                        {p.ikon} {p.ad}
                      </span>
                      <span className="shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-black text-white" style={{ background: p.renk }}>
                        {sayac.get(p.anahtar) ?? 0}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[12.5px] text-[#6b7290]">{p.ozet}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          /* ---------------- Ara & Sor ---------------- */
          <>
            <form action="/peri" className="mt-1 flex gap-2">
              <input type="hidden" name="s" value="sor" />
              <input
                name="ara"
                defaultValue={sp.ara ?? ""}
                placeholder="Peri'nin hafızasında ara: whatsapp, video, mobilya…"
                className="min-w-0 flex-1 rounded-xl bg-white px-3 py-2.5 text-[14px] text-[#0e1534] shadow-sm outline-none"
              />
              <button className="shrink-0 rounded-xl bg-[#4f46e5] px-4 text-[14px] font-extrabold text-white">Ara</button>
            </form>
            <PeriyeSor />
            {istekler.some((x) => x.tur !== "proje") && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {istekler
                  .filter((x) => x.tur !== "proje")
                  .slice(0, 10)
                  .map((x) =>
                    cip(
                      konuSecili === x.konu,
                      x.durum === "bitti" ? bag({ s: "sor", q: konuSecili === x.konu ? undefined : x.id }) : bag({ s: "sor" }),
                      `${x.durum === "bitti" ? "✅" : x.durum === "hata" ? "⚠️" : x.durum === "calisiyor" ? "⏳" : "🕐"} ${x.konu.slice(0, 34)}${x.durum === "bitti" ? ` (${x.adet ?? 0})` : ""}`,
                      "#0e1534"
                    )
                  )}
              </div>
            )}
            {kartlar}
            {rapor && (
              <section className="mt-5 rounded-[1.3rem] bg-white p-4 shadow-sm">
                <p className="text-[12px] font-black uppercase tracking-wider text-[#92400e]">🏆 Haftanın efsaneleri · {tarihYaz(rapor.tarih)}</p>
                <div className="mt-2 whitespace-pre-wrap text-[13.5px] leading-relaxed text-[#1f2544]">{temizMd(rapor.metin)}</div>
              </section>
            )}
          </>
        )}
      </main>
    </TamEkran>
  );
}
