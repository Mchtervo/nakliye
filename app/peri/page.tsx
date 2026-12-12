import type { Metadata, Viewport } from "next";
import Link from "@/components/peri/PLink";
import { redirect } from "next/navigation";
import { aktifBaglam } from "@/lib/baglam";
import KurDugmesi from "@/components/peri/KurDugmesi";
import TamEkran from "@/components/peri/TamEkran";
import FikirIslemleri from "@/components/peri/FikirIslemleri";
import PeriyeSor from "@/components/peri/PeriyeSor";
import PeriBildirim from "@/components/peri/PeriBildirim";
import ProjeDosyasiIste from "@/components/peri/ProjeDosyasiIste";
import WikiMetin from "@/components/peri/WikiMetin";
import { RadarKarar, RadarTara } from "@/components/peri/RadarIslemleri";
import { BIZDE_YAZI, NEREYE_YAZI, radarAyar, radarDurum, radarKuyruk, radarVeri, type RadarMadde } from "@/lib/ilhamRadar";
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
import { TEMALAR, kelimeVar, norm, temaBilgi } from "@/lib/ilhamTema";
import { nobetOku } from "@/lib/ilhamNobet";
import { sosyalHafizaOku } from "@/lib/ilhamSosyal";
import { WIKI_TURLER, wikiBaglantilari, wikiCoz, wikiSayfaOku, wikiSayfalari } from "@/lib/ilhamWiki";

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
  { kod: "radar", ad: "Radar", ikon: "📡" },
  { kod: "konu", ad: "Konular", ikon: "📚" },
  { kod: "firsat", ad: "Fırsatlar", ikon: "⭐" },
  { kod: "proje", ad: "Projeler", ikon: "🗂️" },
  { kod: "sor", ad: "Ara & Sor", ikon: "🔎" },
] as const;
type Sekme = (typeof SEKMELER)[number]["kod"];

const SAYFA_BOYU = 10;

/** "Hangi yapay zekâ" süzgeci: fikrin metninde geçen model / firma adlarından bulunur. */
const MODELLER = [
  { kod: "claude", ad: "Claude", ikon: "🟠", kelimeler: ["claude", "anthropic", "opus", "sonnet", "haiku", "fable"] },
  { kod: "openai", ad: "ChatGPT / OpenAI", ikon: "🟢", kelimeler: ["gpt", "chatgpt", "openai", "sora", "codex"] },
  { kod: "gemini", ad: "Gemini / Google", ikon: "🔵", kelimeler: ["gemini", "google", "deepmind", "veo", "nano banana", "imagen"] },
  { kod: "grok", ad: "Grok", ikon: "⚫", kelimeler: ["grok", "xai"] },
  { kod: "cin", ad: "DeepSeek / Qwen / Kimi", ikon: "🔴", kelimeler: ["deepseek", "qwen", "kimi", "glm", "minimax", "hailuo", "seedance", "kling"] },
  { kod: "acik", ad: "Açık kaynak", ikon: "🟣", kelimeler: ["open source", "open-source", "opensource", "açık kaynak", "llama", "mistral", "ollama", "gemma", "hugging face", "huggingface"] },
  { kod: "video", ad: "Video & görsel", ikon: "🎬", kelimeler: ["video", "görsel", "image", "midjourney", "flux", "runway", "kling", "veo", "sora", "higgsfield", "comfyui", "remotion", "avatar"] },
] as const;
const modelMetni = (f: IlhamFikir) => norm(`${f.baslik} ${f.ne_yapmislar} ${f.nasil_yapilmis ?? ""} ${(f.etiketler ?? []).join(" ")}`);
/** Fikrin metninde bu yapay zekâya ait KELİME geçiyor mu ("OpenAI" bulunur; "sorar" sora sayılmaz). */
const modelUyar = (m: { kelimeler: readonly string[] }, f: IlhamFikir) => {
  const t = modelMetni(f);
  return m.kelimeler.some((k) => kelimeVar(t, k));
};

const tarihYaz = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

const temizMd = (m: string) => m.replace(/\*\*/g, "").replace(/^#+\s*/gm, "");

function sonHaftaSayisi(l: { tarih: string }[]) {
  const sinir = Date.now() - 7 * 864e5;
  return l.filter((f) => new Date(f.tarih).getTime() >= sinir).length;
}

const yarimSaatIcinde = (iso: string) => Date.now() - new Date(iso).getTime() < 30 * 60e3;

function tazeRapor(r?: { tarih: string; metin: string }) {
  return r && Date.now() - new Date(r.tarih).getTime() < 8 * 864e5 ? r : null;
}

const bombaMi = (f: IlhamFikir) => Boolean(f.firsat) || (f.etiketler ?? []).some((e) => /bomba/i.test(e));
const cevherMi = (f: IlhamFikir) => (f.etiketler ?? []).some((e) => /gizli/i.test(e));

type Sp = { a?: string; b?: string; c?: string; s?: string; p?: string; k?: string; f?: string; o?: string; q?: string; ara?: string; sayfa?: string; d?: string; t?: string; g?: string; m?: string; w?: string; v?: string };

/* ---------- Küçük parçalar (panel-tasarim: tek vurgu, nötr yüzey, çizgi ikon) ---------- */

const IKON: Record<string, React.ReactNode> = {
  akis: <path d="M4 6h16M4 12h16M4 18h10" />,
  firsat: <path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" />,
  konu: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </>
  ),
  proje: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  sor: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.2-4.2" />
    </>
  ),
  radar: (
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2" />
    </>
  ),
  geri: <path d="M15 18l-6-6 6-6" />,
  dis: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
};

function Ikon({ ad, boyut = 20 }: { ad: string; boyut?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={boyut} height={boyut} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {IKON[ad]}
    </svg>
  );
}

function Puan({ n, renk }: { n: number; renk: string }) {
  return (
    <span className="inline-flex gap-[3px]" aria-label={`${n}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="h-[5px] w-3 rounded-full" style={{ background: i <= n ? renk : "#e4e7f0" }} />
      ))}
    </span>
  );
}

function Meta({ f, projeAd }: { f: IlhamFikir; projeAd: Map<string, IlhamProje> }) {
  const p = projeAd.get(fikirProjeleri(f)[0]);
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-[var(--p-soluk)]">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p?.renk ?? "#9aa0b8" }} />
      <span className="truncate">{p?.ad.split(" (")[0].split(" / ")[0] ?? "Genel"}</span>
      <span aria-hidden>·</span>
      <span className="truncate">{temaBilgi(f.tema).ad}</span>
    </div>
  );
}

function Isaretler({ f }: { f: IlhamFikir }) {
  if (!f.firsat && !f.etki && !f.eskidi) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5 text-[11.5px] font-bold">
      {f.eskidi && (
        <span className="rounded-md bg-[#f3f4f6] px-1.5 py-0.5 text-[#6b7280]" title="Listelerde gizli, arşivde duruyor. Hâlâ işine yarıyorsa Yap ya da Beğen de: geri gelir.">
          Eskidi · {f.eskidi.neden.length > 60 ? `${f.eskidi.neden.slice(0, 59)}…` : f.eskidi.neden}
        </span>
      )}
      {f.firsat && <span className="rounded-md bg-[#ecfdf3] px-1.5 py-0.5 text-[#15803d]">TR&apos;de yok · fırsat</span>}
      {f.etki && <span className="rounded-md bg-[var(--p-yuzey2)] px-1.5 py-0.5 text-[#b4233c]">▲ {f.etki.length > 34 ? `${f.etki.slice(0, 33)}…` : f.etki}</span>}
    </div>
  );
}

export default async function IlhamPerisi({ searchParams }: { searchParams: Promise<Sp> }) {
  const b = await aktifBaglam().catch(() => null);
  if (b?.rol !== "admin") redirect("/");
  const sp = await searchParams;
  const sekme: Sekme = (sp.g === "projeler" || sp.g === "dosya" ? "proje" : sp.g === "rapor" ? "sor" : (SEKMELER.find((x) => x.kod === sp.s)?.kod ?? "akis")) as Sekme;

  const [tum, turlar, istekler, haftalik, nobet, sosyal] = await Promise.all([ilhamFikirleri(), ilhamTurlari(), ilhamIstekleri(), ilhamHaftalik(), nobetOku(), sp.s === "sor" ? sosyalHafizaOku().catch(() => null) : null]);
  const projeler = ilhamProjeleri();
  const projeAd = new Map(projeler.map((p) => [p.anahtar, p]));
  const dosyalar = projeDosyalari();
  const sonTur = turlar[0];
  const rapor = tazeRapor(haftalik[0]);
  const bag = (y: Sp) => {
    const q = new URLSearchParams(Object.entries(y).filter(([, v]) => v) as [string, string][]);
    return `/peri${q.size ? `?${q}` : ""}`;
  };

  const acik = sp.f ? tum.find((x) => x.id === sp.f) : null;
  const dosyaMetni = sp.d ? projeDosyasiOku(sp.d) : null;
  // Peri'nin ansiklopedisi (wiki): Konular sekmesinde liste, ?w=tur/slug ile sayfa
  const wikiMd = sp.w && !acik && !dosyaMetni ? wikiSayfaOku(sp.w) : null;
  const wSayfalar = sekme === "konu" || wikiMd ? wikiSayfalari() : [];
  const wAcik = wikiMd ? wSayfalar.find((x) => x.yol === sp.w) ?? null : null;
  const geriBag = wAcik ? wSayfalar.filter((x) => x.yol !== wAcik.yol && wikiBaglantilari(wikiSayfaOku(x.yol) ?? "").some((h) => wikiCoz(h, wSayfalar)?.yol === wAcik.yol)) : [];

  const proje = projeler.find((p) => p.anahtar === sp.p) ?? null;
  const kat = (Object.keys(KAT) as IlhamKategori[]).find((k) => k === sp.k) ?? null;
  const ara = norm((sp.ara ?? "").trim()).slice(0, 80);
  const tema = TEMALAR.find((t) => t.kod === sp.c) ?? null;
  /** "Bana göre değil" denenler hiçbir listede ve sayıda görünmez */
  const konuSecili = sp.q ? (istekler.find((x) => x.id === sp.q)?.konu ?? null) : null;
  // "Eskidi" işaretliler (gece ayıklayıcı: yerini yenisi aldı / süresi geçti) listelerde yok; arşivde durur, aramada çıkar
  const gorunen = tum.filter((f) => f.oy !== "begenme" && (!f.eskidi || (sekme === "sor" && (ara || konuSecili))));
  const firsatTuru = sp.t === "cevher" ? "cevher" : sp.t === "yap" ? "yap" : "bomba";
  const model = MODELLER.find((x) => x.kod === sp.m) ?? null;

  // Gelişim Radarı (rakip / panel / site / yapay zekâ / görsel / müşteri / büyüme araştırması)
  const rAyar = sekme === "radar" ? radarAyar() : {};
  const rKod = sp.p && rAyar[sp.p] ? sp.p : Object.keys(rAyar)[0];
  const rProje = rKod ? rAyar[rKod] : null;
  const rVeri = rProje ? radarVeri(rKod) : null;
  const rDurum = rProje ? radarDurum(rKod) : {};
  const rKuyruk = rProje ? radarKuyruk().filter((x) => x.proje === rKod) : [];
  const rAlan = rProje?.alanlar.find((x) => x.kod === sp.a) ?? null;
  const rFiltre = ["yok", "zayif", "yap", "acik", "ses"].includes(sp.b ?? "") ? sp.b! : "";
  const rTum = (rVeri?.maddeler ?? []).filter((m) => rDurum[m.id] !== "gerekyok" && rDurum[m.id] !== "var");
  const rListe = rTum
    .filter((m) => !rAlan || m.alan === rAlan.kod)
    .filter((m) => (rFiltre === "yok" ? m.bizde === "yok" : rFiltre === "zayif" ? m.bizde === "zayif" : rFiltre === "yap" ? rDurum[m.id] === "yap" : rFiltre === "acik" ? !rDurum[m.id] : rFiltre === "ses" ? m.ses_getirir : true))
    .sort((a, c) => (sp.o === "iyi" ? c.fayda - a.fayda || a.zorluk - c.zorluk : 0));
  const rSayfa = Math.min(Math.max(1, Math.ceil(rListe.length / SAYFA_BOYU)), Math.max(1, Number(sp.sayfa) || 1));
  const rSonTur = rAlan ? rVeri?.turlar.find((t) => t.alan === rAlan.kod) : rVeri?.turlar[0];
  const rIsEmri = (m: RadarMadde) =>
    `${rProje?.ad ?? ""} için şu iyileştirmeyi yap (Peri Radar bulgusu):\n\n${m.baslik}\nKaynak: ${m.kim} — ${m.url}\nOnlar ne yapmış: ${m.ne}${m.kanit ? `\nKanıt: ${m.kanit}` : ""}\nBizde: ${BIZDE_YAZI[m.bizde]} · Nereye: ${NEREYE_YAZI[m.nereye] ?? m.nereye}\nÖneri: ${m.oneri}${m.nasil.length ? `\nAdımlar:\n${m.nasil.map((x, i) => `${i + 1}. ${x}`).join("\n")}` : ""}\n\nÖnce mevcut kodu incele, sonra uygula ve gerçek akışla test et.`;

  /** İnsanların yapay zekâyla yaptığı gerçek işler (patron isteği) */
  const vitrinMi = (f: IlhamFikir) => f.etiketler.some((e) => /vitrin/i.test(e));
  let liste = gorunen;
  if (sekme === "akis")
    liste = liste.filter((f) => (!tema || f.tema === tema.kod) && (!proje || fikirProjeleri(f).includes(proje.anahtar)) && (!kat || f.kategori === kat) && (!model || modelUyar(model, f)) && (sp.v !== "1" || vitrinMi(f)));
  if (sekme === "firsat") liste = gorunen.filter((f) => (firsatTuru === "yap" ? f.oy === "yap" : firsatTuru === "cevher" ? cevherMi(f) : bombaMi(f)));
  if (sekme === "konu" || sekme === "radar") liste = [];
  if (sekme === "sor")
    liste =
      ara || konuSecili
        ? liste.filter(
            (f) =>
              (!konuSecili || f.konu === konuSecili) &&
              (!ara || norm([f.baslik, f.ne_yapmislar, f.bize_fikir, f.nasil_yapilmis ?? "", f.sektor ?? "", ...(f.etiketler ?? [])].join(" ")).includes(ara) || norm(f.url).includes(ara))
          )
        : [];
  if (sp.o === "iyi") liste = [...liste].sort((a, c) => c.fayda - a.fayda || a.zorluk - c.zorluk);
  const toplam = liste.length;
  const toplamSayfa = Math.max(1, Math.ceil(toplam / SAYFA_BOYU));
  const sayfa = Math.min(toplamSayfa, Math.max(1, Number(sp.sayfa) || 1));
  const goster = liste.slice((sayfa - 1) * SAYFA_BOYU, sayfa * SAYFA_BOYU);
  const sayac = new Map<string, number>();
  for (const f of gorunen) for (const p of fikirProjeleri(f)) sayac.set(p, (sayac.get(p) ?? 0) + 1);
  const temaSayac = new Map<string, IlhamFikir[]>();
  for (const f of gorunen) temaSayac.set(f.tema ?? "diger", [...(temaSayac.get(f.tema ?? "diger") ?? []), f]);

  const cip = (aktif: boolean, href: string, yazi: React.ReactNode, sayi?: number, nokta?: string) => (
    <Link href={href} className="peri-cip" data-aktif={aktif ? "1" : "0"}>
      {nokta && <span className="h-2 w-2 rounded-full" style={{ background: nokta }} />}
      {yazi}
      {sayi !== undefined && <span className="peri-sayi">{sayi}</span>}
    </Link>
  );

  const sira = (etiket: string, icerik: React.ReactNode) => (
    <div className="mt-3">
      <p className="peri-etiket mb-1.5">{etiket}</p>
      <div className="flex flex-wrap gap-1.5">{icerik}</div>
    </div>
  );

  const kartlar = (
    <>
      {goster.length === 0 ? (
        <div className="peri-kart mt-4 p-6 text-center">
          <p className="text-[15px] font-bold">{sekme === "sor" ? "Ne aramak istersin?" : "Bu seçimde henüz fikir yok"}</p>
          <p className="mt-1 text-[13px] text-[var(--p-soluk)]">{sekme === "sor" ? "Yukarıya bir kelime yaz ya da Peri'ye bir konu sor." : "Peri her saat yeni şeyler getiriyor."}</p>
        </div>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {goster.map((f, i) => (
            <li key={f.id} className="peri-giris" style={{ animationDelay: `${Math.min(i, 7) * 40}ms` }}>
              <Link href={bag({ ...sp, f: f.id })} className="peri-kart flex h-full flex-col overflow-hidden">
                {f.gorsel ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.gorsel} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-[1.91/1] w-full border-b border-[var(--p-cizgi)] bg-[var(--p-yuzey2)] object-cover" />
                ) : (
                  <div className="aspect-[1.91/1] w-full border-b border-[var(--p-cizgi)] bg-[var(--p-yuzey2)]" />
                )}
                <div className="flex flex-1 flex-col p-4">
                  <Meta f={f} projeAd={projeAd} />
                  <h3 className="mt-1.5 line-clamp-2 text-[15.5px] font-bold leading-snug">{f.baslik}</h3>
                  <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[var(--p-soluk)]">{f.bize_fikir}</p>
                  <Isaretler f={f} />
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-[11.5px] font-semibold text-[var(--p-soluk)]">
                    <span className="flex items-center gap-1.5">
                      Fayda <Puan n={f.fayda} renk="#16a34a" />
                    </span>
                    <span>
                      {f.oy === "yap" ? "Yapılacak · " : ""}
                      {tarihYaz(f.tarih)}
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {toplamSayfa > 1 && (
        <nav className="mt-5 flex flex-wrap items-center justify-center gap-1.5" aria-label="Sayfalar">
          {sayfa > 1 && (
            <Link href={bag({ ...sp, sayfa: String(sayfa - 1) })} className="peri-dugme peri-dugme-ikincil !px-3" aria-label="Önceki sayfa">
              <Ikon ad="geri" boyut={18} />
            </Link>
          )}
          {Array.from({ length: toplamSayfa }, (_, i) => i + 1)
            .filter((n) => n === 1 || n === toplamSayfa || Math.abs(n - sayfa) <= 1)
            .map((n, i, d) => (
              <span key={n} className="flex items-center gap-1.5">
                {i > 0 && n - d[i - 1] > 1 && <span className="text-[var(--p-soluk)]">…</span>}
                <Link href={bag({ ...sp, sayfa: String(n) })} className={`peri-dugme min-w-11 !px-3 ${n === sayfa ? "peri-dugme-ana" : "peri-dugme-ikincil"}`}>
                  {n}
                </Link>
              </span>
            ))}
          {sayfa < toplamSayfa && (
            <Link href={bag({ ...sp, sayfa: String(sayfa + 1) })} className="peri-dugme peri-dugme-ikincil !px-3" aria-label="Sonraki sayfa">
              <span className="rotate-180">
                <Ikon ad="geri" boyut={18} />
              </span>
            </Link>
          )}
          <span className="w-full pt-1 text-center text-[12px] text-[var(--p-soluk)]">
            {toplam} fikir · sayfa {sayfa} / {toplamSayfa}
          </span>
        </nav>
      )}
    </>
  );

  const sekmeLink = (x: (typeof SEKMELER)[number], alt: boolean) => {
    const aktif = sekme === x.kod && !acik && !dosyaMetni;
    return (
      <Link
        key={x.kod}
        href={bag({ s: x.kod })}
        aria-current={aktif ? "page" : undefined}
        className={
          alt
            ? `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11.5px] font-bold ${aktif ? "text-[var(--p-vurgu)]" : "text-[var(--p-soluk)]"}`
            : `flex min-h-11 items-center gap-2 rounded-[10px] px-4 text-[14px] font-bold ${aktif ? "bg-[var(--p-yazi)] text-white" : "text-[var(--p-soluk)] hover:text-[var(--p-yazi)]"}`
        }
      >
        <Ikon ad={x.kod} boyut={alt ? 22 : 18} />
        {x.ad}
      </Link>
    );
  };

  return (
    <TamEkran arkaPlan="#f4f5f9" metinRenk="#0e1534">
      <div className="peri min-h-dvh">
        {/* Başlık: düz lacivert (Nakliye ile aynı dil), tek satır özet */}
        <header className="bg-[var(--p-lacivert)] px-4 pb-4 pt-[max(0.9rem,env(safe-area-inset-top))] text-white">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
            <Link href="/peri" className="flex min-w-0 items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/peri-192.png" alt="" className="h-10 w-10 shrink-0 rounded-[10px]" />
              <span className="min-w-0">
                <span className="block text-[18px] font-extrabold leading-tight">İlham Perisi</span>
                <span className="block truncate text-[12px] text-[#aab3e6]">
                  {gorunen.length} fikir · bu hafta {sonHaftaSayisi(gorunen)}
                  {sonTur ? ` · son tur ${new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(new Date(sonTur.tarih))}` : ""}
                </span>
              </span>
            </Link>
            <PeriBildirim acikAnahtar={pushAcikAnahtar()} />
          </div>
          <div className="mx-auto mt-3 max-w-4xl empty:hidden">
            <KurDugmesi />
          </div>
        </header>

        {/* Masaüstü sekmeleri */}
        <nav className="sticky top-0 z-10 hidden border-b border-[var(--p-cizgi)] bg-[var(--p-bg)]/95 px-4 py-2 backdrop-blur sm:block" aria-label="Bölümler">
          <div className="mx-auto flex max-w-4xl gap-1">{SEKMELER.map((x) => sekmeLink(x, false))}</div>
        </nav>

        <main className="mx-auto max-w-4xl px-4 pb-28 pt-4 sm:pb-12">
          {sp.f && !acik && (
            <div className="peri-kart mb-4 p-4 text-[14px]">
              Bu fikir bulunamadı. <Link href={bag({ ...sp, f: undefined })} className="font-bold text-[var(--p-vurgu)]">Listeye dön</Link>
            </div>
          )}
          {acik ? (
            <article className="peri-kart peri-giris overflow-hidden">
              {acik.gorsel && (
                <a href={acik.url} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={acik.gorsel} alt="" referrerPolicy="no-referrer" className="max-h-96 w-full border-b border-[var(--p-cizgi)] bg-[var(--p-yuzey2)] object-cover" />
                </a>
              )}
              <div className="p-5">
                <Link href={bag({ ...sp, f: undefined })} className="inline-flex min-h-11 items-center gap-1 text-[13.5px] font-bold text-[var(--p-vurgu)]">
                  <Ikon ad="geri" boyut={18} /> Listeye dön
                </Link>
                <Meta f={acik} projeAd={projeAd} />
                <h2 className="mt-2 text-[22px] font-extrabold leading-tight tracking-[-0.01em]">{acik.baslik}</h2>
                <Isaretler f={acik} />
                <dl className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-[10px] bg-[var(--p-yuzey2)] p-3">
                    <dt className="peri-etiket">Fayda</dt>
                    <dd className="mt-1.5">
                      <Puan n={acik.fayda} renk="#16a34a" />
                    </dd>
                  </div>
                  <div className="rounded-[10px] bg-[var(--p-yuzey2)] p-3">
                    <dt className="peri-etiket">Zorluk</dt>
                    <dd className="mt-1.5">
                      <Puan n={acik.zorluk} renk="#dc2626" />
                    </dd>
                  </div>
                  <div className="rounded-[10px] bg-[var(--p-yuzey2)] p-3">
                    <dt className="peri-etiket">Süre</dt>
                    <dd className="mt-1 text-[13.5px] font-bold">{acik.sure ?? "—"}</dd>
                  </div>
                </dl>

                <section className="mt-5 rounded-[10px] border-l-4 border-[var(--p-vurgu)] bg-[var(--p-vurgu-acik)] p-4">
                  <p className="peri-etiket !text-[var(--p-vurgu)]">Biz ne yaparız</p>
                  <p className="mt-1.5 text-[15px] leading-relaxed">{acik.bize_fikir}</p>
                </section>
                {acik.kendimiz_yapariz && (
                  <section className="mt-5 rounded-[10px] border border-[var(--p-cizgi)] bg-[var(--p-yuzey2)] p-4">
                    <p className="peri-etiket">{acik.parali ? "Paralı ürün — aynısını kendimiz nasıl yaparız" : "Kendimiz nasıl yaparız"}</p>
                    <p className="mt-1.5 text-[14.5px] leading-relaxed">{acik.kendimiz_yapariz}</p>
                  </section>
                )}
                {acik.ne_yapmislar && (
                  <section className="mt-5">
                    <p className="peri-etiket">Ne yapmışlar</p>
                    <p className="mt-1.5 text-[14.5px] leading-relaxed">{acik.ne_yapmislar}</p>
                  </section>
                )}
                {acik.nasil_yapilmis && (
                  <section className="mt-5">
                    <p className="peri-etiket">Nasıl yapılmış</p>
                    <p className="mt-1.5 text-[14.5px] leading-relaxed">{acik.nasil_yapilmis}</p>
                  </section>
                )}
                {acik.nasil && acik.nasil.length > 0 && (
                  <section className="mt-5">
                    <p className="peri-etiket">Adım adım</p>
                    <ol className="mt-2 space-y-2">
                      {acik.nasil.map((a, i) => (
                        <li key={i} className="flex gap-3 text-[14.5px] leading-relaxed">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--p-yazi)] text-[12px] font-bold text-white">{i + 1}</span>
                          <span>{a.replace(/^\d+[.)]\s*/, "")}</span>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
                <div className="mt-5 flex flex-wrap gap-2">
                  <a href={acik.url} target="_blank" rel="noopener noreferrer" className="peri-dugme peri-dugme-ikincil">
                    Kaynağa git <Ikon ad="dis" boyut={16} />
                  </a>
                  {acik.paylasim && (
                    <a href={acik.paylasim} target="_blank" rel="noopener noreferrer" className="peri-dugme peri-dugme-ikincil">
                      {/threads\./.test(acik.paylasim) ? "Threads paylaşımı" : "X paylaşımı"} <Ikon ad="dis" boyut={16} />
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
                    acik.kendimiz_yapariz ? `Kendimiz nasıl yaparız (paralı ürün kopyalanmaz, kendimiz kurarız): ${acik.kendimiz_yapariz}` : "",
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
            <article className="peri-kart peri-giris p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={bag({ s: "proje" })} className="inline-flex min-h-11 items-center gap-1 text-[13.5px] font-bold text-[var(--p-vurgu)]">
                  <Ikon ad="geri" boyut={18} /> Projeler
                </Link>
                <a href={`https://github.com/Mchtervo/ilham-perisi-hafiza/blob/main/proje-dosyalari/${sp.d}/DOSYA.md`} target="_blank" rel="noopener noreferrer" className="peri-dugme peri-dugme-ikincil">
                  GitHub&apos;da aç <Ikon ad="dis" boyut={16} />
                </a>
              </div>
              <div className="mt-3 whitespace-pre-wrap text-[14.5px] leading-relaxed">{temizMd(dosyaMetni)}</div>
            </article>
          ) : wikiMd && wAcik ? (
            <article className="peri-kart peri-giris p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={bag({ s: "konu" })} className="inline-flex min-h-11 items-center gap-1 text-[13.5px] font-bold text-[var(--p-vurgu)]">
                  <Ikon ad="geri" boyut={18} /> Ansiklopedi
                </Link>
                <span className="text-[12px] font-semibold text-[var(--p-soluk)]">
                  {WIKI_TURLER.find((t) => t.kod === wAcik.tur)?.ad} · güncellendi {wAcik.guncel}
                </span>
              </div>
              <div className="mt-2">
                <WikiMetin md={wikiMd} sayfalar={wSayfalar} />
              </div>
              {geriBag.length > 0 && (
                <section className="mt-6 border-t border-[var(--p-cizgi)] pt-4">
                  <p className="peri-etiket">Bu sayfaya bağlananlar</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {geriBag.map((x) => (
                      <Link key={x.yol} href={bag({ s: "konu", w: x.yol })} className="rounded-full border border-[var(--p-cizgi)] px-3 py-1.5 text-[13px] font-semibold">
                        {x.baslik}
                      </Link>
                    ))}
                  </div>
                </section>
              )}
            </article>
          ) : sekme === "akis" ? (
            <>
              <h1 className="text-[22px] font-extrabold tracking-[-0.01em]">{tema ? tema.ad : "Akış"}</h1>
              {!tema && nobet?.son && (
                <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-[var(--p-soluk)]">
                  <span className={`h-2 w-2 rounded-full ${yarimSaatIcinde(nobet.son) ? "bg-[#16a34a]" : "bg-[#9aa0b8]"}`} />
                  Canlı takip (X + Threads): son bakış {new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(new Date(nobet.son))} · incelenmeyi bekleyen {nobet.kuyruk.length} paylaşım
                </p>
              )}
              {tema && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-[13px] text-[var(--p-soluk)]">{temaSayac.get(tema.kod)?.length ?? 0} fikir bu konuda</span>
                  <Link href={bag({ s: "akis", p: proje?.anahtar, k: kat ?? undefined, o: sp.o, m: model?.kod })} className="peri-cip" data-aktif="1">
                    Konu: {tema.ad} ✕
                  </Link>
                  <Link href={bag({ s: "konu" })} className="text-[13px] font-bold text-[var(--p-vurgu)]">
                    Bütün konular
                  </Link>
                </div>
              )}
              {sira(
                "Proje",
                <>
                  {cip(!proje, bag({ s: "akis", c: tema?.kod, k: kat ?? undefined, o: sp.o, m: model?.kod }), "Hepsi", gorunen.length)}
                  {projeler.map((p) => cip(proje?.anahtar === p.anahtar, bag({ s: "akis", c: tema?.kod, p: p.anahtar, k: kat ?? undefined, o: sp.o, m: model?.kod }), p.ad.split(" (")[0].split(" / ")[0], sayac.get(p.anahtar) ?? 0, p.renk))}
                </>
              )}
              {sira(
                "Yapay zekâ",
                MODELLER.map((x) =>
                  cip(model?.kod === x.kod, bag({ s: "akis", c: tema?.kod, p: proje?.anahtar, k: kat ?? undefined, o: sp.o, m: model?.kod === x.kod ? undefined : x.kod }), x.ad, gorunen.filter((f) => (!proje || fikirProjeleri(f).includes(proje.anahtar)) && modelUyar(x, f)).length)
                )
              )}
              {sira(
                "Kaynak ve sıralama",
                <>
                  {(Object.keys(KAT) as IlhamKategori[]).map((k) => cip(kat === k, bag({ s: "akis", c: tema?.kod, p: proje?.anahtar, k: kat === k ? undefined : k, o: sp.o, m: model?.kod }), KAT[k].ad))}
                  {cip(sp.o === "iyi", bag({ s: "akis", c: tema?.kod, p: proje?.anahtar, k: kat ?? undefined, o: sp.o === "iyi" ? undefined : "iyi", m: model?.kod }), "En faydalı önce")}
                  {cip(sp.v === "1", bag({ s: "akis", c: tema?.kod, p: proje?.anahtar, k: kat ?? undefined, o: sp.o, m: model?.kod, v: sp.v === "1" ? undefined : "1" }), "🎬 Vitrin: yapılmış işler", gorunen.filter(vitrinMi).length)}
                </>
              )}
              {kartlar}
            </>
          ) : sekme === "konu" ? (
            <>
              <h1 className="text-[22px] font-extrabold tracking-[-0.01em]">Ansiklopedi</h1>
              <p className="mt-1 text-[13.5px] text-[var(--p-soluk)]">
                Peri her gece bulduklarını sindirip buraya yazar: hangi araç ne işe yarar, bir iş adım adım nasıl yapılır, hangi projemize ne lazım. Sayfalar birbirine bağlı.
              </p>
              {wSayfalar.length === 0 ? (
                <p className="peri-kart mt-4 p-4 text-[13.5px] text-[var(--p-soluk)]">İlk sayfalar bu gece yazılacak.</p>
              ) : (
                WIKI_TURLER.map((t) => {
                  const l = wSayfalar.filter((x) => x.tur === t.kod);
                  if (!l.length) return null;
                  return (
                    <section key={t.kod} className="mt-4">
                      <p className="peri-etiket">
                        {t.ad} · {l.length}
                      </p>
                      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                        {l.map((x) => (
                          <li key={x.yol}>
                            <Link href={bag({ s: "konu", w: x.yol })} className="peri-kart block h-full p-3.5">
                              <span className="block truncate text-[15px] font-bold">{x.baslik}</span>
                              {x.ozet && <span className="mt-0.5 line-clamp-2 block text-[13px] text-[var(--p-soluk)]">{x.ozet}</span>}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })
              )}
              <h2 className="mt-8 text-[18px] font-extrabold tracking-[-0.01em]">Konular</h2>
              <p className="mt-1 text-[13.5px] text-[var(--p-soluk)]">Peri&apos;nin bulduğu her fikir konu konu. Hiçbir fikir silinmez; hepsi burada ve GitHub hafızasında durur.</p>
              <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {TEMALAR.filter((t) => temaSayac.has(t.kod))
                  .sort((a, c) => (temaSayac.get(c.kod)?.length ?? 0) - (temaSayac.get(a.kod)?.length ?? 0))
                  .map((t) => {
                    const l = temaSayac.get(t.kod) ?? [];
                    const yeni = sonHaftaSayisi(l);
                    return (
                      <li key={t.kod}>
                        <Link href={`/peri?s=akis&c=${t.kod}`} className="peri-kart block h-full p-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-2 text-[15px] font-bold">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.renk }} />
                              <span className="truncate">{t.ad}</span>
                            </span>
                            <span className="shrink-0 text-[13px] font-bold text-[var(--p-soluk)]">{l.length}</span>
                          </div>
                          {yeni > 0 && <p className="mt-1 text-[12px] font-semibold text-[#15803d]">bu hafta {yeni} yeni</p>}
                          <ul className="mt-2 space-y-1">
                            {l.slice(0, 2).map((f) => (
                              <li key={f.id} className="truncate text-[13px] text-[var(--p-soluk)]">
                                · {f.baslik}
                              </li>
                            ))}
                          </ul>
                        </Link>
                      </li>
                    );
                  })}
              </ul>
            </>
          ) : sekme === "radar" ? (
            !rProje || !rVeri ? (
              <p className="peri-kart p-5 text-[14px]">Radar ayarı bulunamadı (deploy/ilham/radar.json).</p>
            ) : (
              <>
                <h1 className="text-[22px] font-extrabold tracking-[-0.01em]">Radar · {rProje.ad}</h1>
                <p className="mt-1 text-[13.5px] text-[var(--p-soluk)]">
                  Rakipler ve dünyada başkaları ne yapmış; kanıtlı olanlar ve bizde eksik olanlar. Her sabah bir alan taranır, 7 alan haftada bir baştan döner.
                </p>
                {Object.keys(rAyar).length > 1 &&
                  sira(
                    "Proje",
                    Object.entries(rAyar).map(([k, p]) => cip(k === rKod, bag({ s: "radar", p: k }), p.ad))
                  )}
                {sira(
                  "Alan",
                  <>
                    {cip(!rAlan, bag({ s: "radar", p: rKod, b: rFiltre || undefined }), "Hepsi", rTum.length)}
                    {rProje.alanlar.map((a) => cip(rAlan?.kod === a.kod, bag({ s: "radar", p: rKod, a: a.kod, b: rFiltre || undefined }), `${a.ikon} ${a.ad}`, rTum.filter((m) => m.alan === a.kod).length))}
                  </>
                )}
                {sira(
                  "Göster",
                  <>
                    {cip(!rFiltre, bag({ s: "radar", p: rKod, a: rAlan?.kod }), "Hepsi")}
                    {cip(rFiltre === "yok", bag({ s: "radar", p: rKod, a: rAlan?.kod, b: "yok" }), "Bizde yok")}
                    {cip(rFiltre === "zayif", bag({ s: "radar", p: rKod, a: rAlan?.kod, b: "zayif" }), "Bizde zayıf")}
                    {cip(rFiltre === "ses", bag({ s: "radar", p: rKod, a: rAlan?.kod, b: "ses" }), "Ses getirir")}
                    {cip(rFiltre === "acik", bag({ s: "radar", p: rKod, a: rAlan?.kod, b: "acik" }), "Karar bekleyen")}
                    {cip(rFiltre === "yap", bag({ s: "radar", p: rKod, a: rAlan?.kod, b: "yap" }), "Yapalım dediklerim")}
                    {cip(sp.o === "iyi", bag({ s: "radar", p: rKod, a: rAlan?.kod, b: rFiltre || undefined, o: sp.o === "iyi" ? undefined : "iyi" }), "En kazandıran önce")}
                  </>
                )}
                {rSonTur && (
                  <section className="peri-kart mt-4 p-4">
                    <p className="peri-etiket">
                      Son tarama · {rProje.alanlar.find((a) => a.kod === rSonTur.alan)?.ad ?? rSonTur.alan} · {tarihYaz(rSonTur.tarih)}
                      {rSonTur.hata ? " · olmadı" : ` · ${rSonTur.adet} yeni`}
                    </p>
                    {rSonTur.ozet && <p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-relaxed">{rSonTur.ozet}</p>}
                  </section>
                )}
                {rAlan && (
                  <div className="mt-3">
                    <RadarTara proje={rKod} alan={rAlan.kod} ad={rAlan.ad} sirada={rKuyruk.some((x) => x.alan === rAlan.kod)} />
                  </div>
                )}
                {rListe.length === 0 ? (
                  <div className="peri-kart mt-4 p-6 text-center">
                    <p className="text-[15px] font-bold">{rVeri.maddeler.length ? "Bu seçimde madde yok" : "Radar henüz ilk taramasını yapmadı"}</p>
                    <p className="mt-1 text-[13px] text-[var(--p-soluk)]">
                      {rVeri.maddeler.length ? "Başka bir alan ya da filtre seç." : "Her sabah 05:10'da bir alan taranır. Beklemek istemezsen yukarıdan bir alan seçip “şimdi tara”ya bas."}
                    </p>
                  </div>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {rListe.slice((rSayfa - 1) * SAYFA_BOYU, rSayfa * SAYFA_BOYU).map((m) => {
                      const alan = rProje.alanlar.find((a) => a.kod === m.alan);
                      return (
                        <li key={m.id} className="peri-kart p-4 sm:p-5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold">
                            <span
                              className="rounded-md px-1.5 py-0.5"
                              style={m.bizde === "yok" ? { background: "#fef2f2", color: "#b91c1c" } : m.bizde === "zayif" ? { background: "#fffbeb", color: "#b45309" } : { background: "#ecfdf3", color: "#15803d" }}
                            >
                              {BIZDE_YAZI[m.bizde]}
                            </span>
                            <span className="rounded-md bg-[var(--p-yuzey2)] px-1.5 py-0.5 text-[var(--p-soluk)]">{NEREYE_YAZI[m.nereye] ?? m.nereye}</span>
                            {alan && <span className="rounded-md bg-[var(--p-yuzey2)] px-1.5 py-0.5 text-[var(--p-soluk)]">{alan.ikon} {alan.ad}</span>}
                            {m.ses_getirir && <span className="rounded-md bg-[var(--p-vurgu-acik)] px-1.5 py-0.5 text-[var(--p-vurgu)]">Ses getirir</span>}
                          </div>
                          <h2 className="mt-2 text-[16px] font-extrabold leading-snug">{m.baslik}</h2>
                          <p className="mt-0.5 text-[12.5px] font-semibold text-[var(--p-soluk)]">
                            <a href={m.url} target="_blank" rel="noopener noreferrer" className="underline decoration-[var(--p-cizgi)] underline-offset-2 hover:text-[var(--p-vurgu)]">
                              {m.kim}
                            </a>{" "}
                            · {tarihYaz(m.tarih)}
                          </p>
                          <p className="mt-2 text-[14px] leading-relaxed">{m.ne}</p>
                          {m.kanit && (
                            <p className="mt-2 rounded-lg bg-[var(--p-yuzey2)] px-3 py-2 text-[13px] leading-relaxed">
                              <span className="font-bold">Kanıt: </span>
                              {m.kanit}
                            </p>
                          )}
                          <p className="mt-2 text-[14px] leading-relaxed">
                            <span className="font-bold">Bizde ne yapalım: </span>
                            {m.oneri}
                          </p>
                          {m.nasil.length > 0 && (
                            <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-[13.5px] leading-relaxed text-[var(--p-soluk)]">
                              {m.nasil.map((x, i) => (
                                <li key={i}>{x}</li>
                              ))}
                            </ol>
                          )}
                          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] font-semibold text-[var(--p-soluk)]">
                            <span className="flex items-center gap-1.5">Fayda <Puan n={m.fayda} renk="#16a34a" /></span>
                            <span className="flex items-center gap-1.5">Zorluk <Puan n={m.zorluk} renk="#f59e0b" /></span>
                            {m.sure && <span>{m.sure}</span>}
                            {m.maliyet && <span>{m.maliyet}</span>}
                          </div>
                          <RadarKarar proje={rKod} id={m.id} karar={(rDurum[m.id] as "yap" | "var" | "gerekyok" | undefined) ?? null} isEmri={rIsEmri(m)} />
                        </li>
                      );
                    })}
                  </ul>
                )}
                {rListe.length > SAYFA_BOYU && (
                  <nav className="mt-5 flex flex-wrap items-center justify-center gap-2" aria-label="Sayfalar">
                    {rSayfa > 1 && (
                      <Link href={bag({ ...sp, sayfa: String(rSayfa - 1) })} className="peri-dugme peri-dugme-ikincil !px-3" aria-label="Önceki sayfa">
                        <Ikon ad="geri" boyut={18} />
                      </Link>
                    )}
                    <span className="text-[12.5px] text-[var(--p-soluk)]">
                      {rListe.length} madde · sayfa {rSayfa} / {Math.ceil(rListe.length / SAYFA_BOYU)}
                    </span>
                    {rSayfa < Math.ceil(rListe.length / SAYFA_BOYU) && (
                      <Link href={bag({ ...sp, sayfa: String(rSayfa + 1) })} className="peri-dugme peri-dugme-ikincil !px-3" aria-label="Sonraki sayfa">
                        <span className="rotate-180">
                          <Ikon ad="geri" boyut={18} />
                        </span>
                      </Link>
                    )}
                  </nav>
                )}
                {rVeri.maddeler.length > rTum.length && (
                  <p className="mt-4 text-center text-[12px] text-[var(--p-soluk)]">“Bizde var” ve “Gerek yok” dediğin {rVeri.maddeler.length - rTum.length} madde gizlendi.</p>
                )}
              </>
            )
          ) : sekme === "firsat" ? (
            <>
              <h1 className="text-[22px] font-extrabold tracking-[-0.01em]">Fırsatlar</h1>
              <p className="mt-1 text-[13.5px] text-[var(--p-soluk)]">Birleştirerek yapılmış yeni işler, az bilinen ama yükselen projeler ve senin &quot;yapalım&quot; dediklerin.</p>
              {sira(
                "Tür",
                <>
                  {cip(firsatTuru === "bomba", bag({ s: "firsat", t: "bomba" }), "Bomba fırsatlar", gorunen.filter(bombaMi).length)}
                  {cip(firsatTuru === "cevher", bag({ s: "firsat", t: "cevher" }), "Gizli cevherler", gorunen.filter(cevherMi).length)}
                  {cip(firsatTuru === "yap", bag({ s: "firsat", t: "yap" }), "Yapılacaklar", gorunen.filter((f) => f.oy === "yap").length)}
                </>
              )}
              {kartlar}
            </>
          ) : sekme === "proje" ? (
            <>
              <h1 className="text-[22px] font-extrabold tracking-[-0.01em]">Projeler</h1>
              <ProjeDosyasiIste />
              {(dosyalar.length > 0 || istekler.some((x) => x.tur === "proje")) && (
                <section className="mt-6">
                  <p className="peri-etiket">Proje dosyaları</p>
                  <ul className="mt-2 space-y-2">
                    {istekler
                      .filter((x) => x.tur === "proje" && x.durum !== "bitti")
                      .map((x) => (
                        <li key={x.id} className="peri-kart flex items-center gap-3 p-4 text-[14px]">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${x.durum === "hata" ? "bg-[#dc2626]" : "animate-pulse bg-[#f59e0b]"}`} />
                          <span className="min-w-0 flex-1 truncate">{x.konu}</span>
                          <span className="shrink-0 text-[12px] font-semibold text-[var(--p-soluk)]">{x.durum === "hata" ? "olmadı" : "hazırlanıyor"}</span>
                        </li>
                      ))}
                    {dosyalar.map((d) => (
                      <li key={d.slug}>
                        <Link href={bag({ s: "proje", d: d.slug })} className="peri-kart flex items-center gap-3 p-4">
                          <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{d.baslik}</span>
                          <span className="shrink-0 text-[12px] text-[var(--p-soluk)]">{tarihYaz(d.tarih)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section className="mt-6">
                <p className="peri-etiket">Projelerim</p>
                <ul className="mt-2 grid gap-2.5 sm:grid-cols-2">
                  {projeler.map((p) => (
                    <li key={p.anahtar}>
                      <Link href={bag({ s: "akis", c: tema?.kod, p: p.anahtar })} className="peri-kart block h-full p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-2 text-[15px] font-bold">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.renk }} />
                            <span className="truncate">{p.ad}</span>
                          </span>
                          <span className="shrink-0 text-[13px] font-bold text-[var(--p-soluk)]">{sayac.get(p.anahtar) ?? 0} fikir</span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-[var(--p-soluk)]">{p.ozet}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : (
            <>
              <h1 className="text-[22px] font-extrabold tracking-[-0.01em]">Ara &amp; Sor</h1>
              <form action="/peri" className="mt-3 flex gap-2">
                <input type="hidden" name="s" value="sor" />
                <input name="ara" defaultValue={sp.ara ?? ""} placeholder="Hafızada ara: whatsapp, video, mobilya…" className="peri-girdi" />
                <button className="peri-dugme peri-dugme-ana shrink-0">Ara</button>
              </form>
              <PeriyeSor />
              {istekler.some((x) => x.tur !== "proje") &&
                sira(
                  "Konu araştırmaları",
                  istekler
                    .filter((x) => x.tur !== "proje")
                    .slice(0, 10)
                    .map((x) =>
                      cip(
                        konuSecili === x.konu,
                        x.durum === "bitti" ? bag({ s: "sor", q: konuSecili === x.konu ? undefined : x.id }) : bag({ s: "sor" }),
                        `${x.durum === "bitti" ? "" : x.durum === "hata" ? "⚠ " : "… "}${x.konu.slice(0, 34)}`,
                        x.durum === "bitti" ? (x.adet ?? 0) : undefined
                      )
                    )
                )}
              {kartlar}
              {sosyal && sosyal.hesaplar.length > 0 && (
                <section className="peri-kart mt-6 p-5">
                  <p className="peri-etiket">Peri&apos;nin takip ettiği hesaplar · {sosyal.hesaplar.length}</p>
                  <p className="mt-1 text-[12.5px] text-[var(--p-soluk)]">İşe yarar paylaşım yapanları kendisi ekler; fikir getirdikçe yükselirler, getirmeyenler düşer.</p>
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {sosyal.hesaplar.slice(0, 60).map((h) => (
                      <li key={`${h.platform}-${h.ad}`}>
                        <a
                          href={h.platform === "x" ? `https://x.com/${h.ad}` : `https://www.threads.com/@${h.ad}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={h.neden}
                          className="peri-cip"
                          data-aktif="0"
                        >
                          <span className="text-[var(--p-soluk)]">{h.platform === "x" ? "X" : "Threads"}</span> @{h.ad}
                          <span className="peri-sayi">{h.puan}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {rapor && (
                <section className="peri-kart mt-6 p-5">
                  <p className="peri-etiket">Haftanın efsaneleri · {tarihYaz(rapor.tarih)}</p>
                  <div className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed">{temizMd(rapor.metin)}</div>
                </section>
              )}
            </>
          )}
        </main>

        {/* Telefonda alt sekme çubuğu (Nakliye'deki gibi; başparmak erişimi) */}
        <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-[var(--p-cizgi)] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden" aria-label="Bölümler">
          {SEKMELER.map((x) => sekmeLink(x, true))}
        </nav>
      </div>
    </TamEkran>
  );
}
