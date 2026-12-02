import Link from "next/link";
import { ilhamFikirleri, ilhamTurlari, type IlhamKategori } from "@/lib/ilham";

export const dynamic = "force-dynamic";

const KAT: Record<IlhamKategori, { ad: string; renk: string; ikon: string }> = {
  claude: { ad: "Claude / Yapay zekâ", renk: "#d97706", ikon: "🧠" },
  github: { ad: "GitHub projesi", renk: "#111827", ikon: "🐙" },
  x: { ad: "X'te paylaşılan", renk: "#2563eb", ikon: "𝕏" },
  dunya: { ad: "Dünyadan", renk: "#059669", ikon: "🌍" },
};

const tarihYaz = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

const nokta = (n: number, renk: string) => (
  <span className="inline-flex gap-0.5" aria-hidden>
    {[1, 2, 3, 4, 5].map((i) => (
      <span key={i} className="h-1.5 w-3 rounded-full" style={{ background: i <= n ? renk : "#e5e7eb" }} />
    ))}
  </span>
);

export default async function IlhamSayfasi({ searchParams }: { searchParams: Promise<{ k?: string; s?: string }> }) {
  const sp = await searchParams;
  const [tum, turlar] = await Promise.all([ilhamFikirleri(), ilhamTurlari()]);
  const kat = (["claude", "github", "x", "dunya"] as const).find((k) => k === sp.k) ?? null;
  const enIyi = sp.s === "iyi";
  let liste = kat ? tum.filter((f) => f.kategori === kat) : tum;
  if (enIyi) liste = [...liste].sort((a, b) => b.fayda - a.fayda || a.zorluk - b.zorluk);
  liste = liste.slice(0, 120);
  const sonTur = turlar[0];
  const link = (k: string | null, s?: string) => `/ilham?${new URLSearchParams({ ...(k ? { k } : {}), ...(s ? { s } : {}) })}`;

  return (
    <div className="ana">
      <div className="mx-auto max-w-2xl px-4 pb-16 pt-6">
        <div className="rounded-[1.6rem] p-5 text-white shadow-[var(--a-golge)]" style={{ background: "linear-gradient(135deg, #1e1b4b, #4f46e5 55%, #f59e0b)" }}>
          <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-[#fde68a]">💡 İlham ekibi</p>
          <h1 className="mt-1 text-[1.7rem] font-black leading-tight">Dünyada neler yapılıyor, biz ne yaparız?</h1>
          <p className="mt-1.5 text-[13.5px] text-[#e0e7ff]">
            Yapay zekâ ekibi 4 saatte bir Claude yeniliklerini, GitHub&apos;daki yeni projeleri ve X&apos;teki paylaşımları tarar; bize yarayanları buraya yazar.
          </p>
          {sonTur && (
            <p className="mt-3 rounded-xl bg-white/15 px-3 py-2 text-[12.5px] backdrop-blur">
              Son tur: {tarihYaz(sonTur.tarih)} · {sonTur.hata ? `⚠️ hata: ${sonTur.hata.slice(0, 80)}` : `${sonTur.adet} yeni fikir`}
              {sonTur.ozet && !sonTur.hata ? <span className="block pt-0.5 text-[#e0e7ff]">{sonTur.ozet}</span> : null}
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={link(null, enIyi ? "iyi" : undefined)} className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${!kat ? "bg-[#4f46e5] text-white" : "bg-white text-[#3b4262]"}`}>
            Hepsi ({tum.length})
          </Link>
          {(Object.keys(KAT) as IlhamKategori[]).map((k) => (
            <Link key={k} href={link(k, enIyi ? "iyi" : undefined)} className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${kat === k ? "bg-[#4f46e5] text-white" : "bg-white text-[#3b4262]"}`}>
              {KAT[k].ikon} {KAT[k].ad}
            </Link>
          ))}
          <Link href={link(kat, enIyi ? undefined : "iyi")} className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${enIyi ? "bg-[#f59e0b] text-white" : "bg-[#fff7d6] text-[#92400e]"}`}>
            ⭐ En faydalılar önce
          </Link>
        </div>

        {liste.length === 0 ? (
          <div className="mt-6 rounded-2xl bg-white p-5 text-[14.5px] shadow-[var(--a-golge)]">
            <p className="font-bold">Henüz fikir yok.</p>
            <p className="mt-1 text-[var(--a-ikincil)]">İlham ekibi ilk turunu tamamlayınca fikirler burada görünecek (4 saatte bir).</p>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {liste.map((f) => {
              const k = KAT[f.kategori];
              return (
                <li key={f.id} className="rounded-[1.3rem] bg-white p-4 shadow-[var(--a-golge)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white" style={{ background: k.renk }}>
                      {k.ikon} {k.ad}
                    </span>
                    <span className="text-[11.5px] text-[var(--a-ikincil)]">{tarihYaz(f.tarih)}</span>
                  </div>
                  <h2 className="mt-2 text-[17px] font-extrabold leading-snug">{f.baslik}</h2>
                  {f.ne_yapmislar && (
                    <p className="mt-1.5 text-[14px] text-[#3b4262]">
                      <b>Ne yapmışlar:</b> {f.ne_yapmislar}
                    </p>
                  )}
                  <p className="mt-2 rounded-xl bg-[#fff7d6] px-3 py-2 text-[14px] text-[#422006]">
                    <b>💡 Biz ne yaparız:</b> {f.bize_fikir}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] font-semibold text-[var(--a-ikincil)]">
                    <span className="flex items-center gap-1.5">Fayda {nokta(f.fayda, "#16a34a")}</span>
                    <span className="flex items-center gap-1.5">Zorluk {nokta(f.zorluk, "#dc2626")}</span>
                    {f.etiketler.map((e) => (
                      <span key={e} className="rounded-full bg-[#eef1fd] px-2 py-0.5 text-[#3730a3]">
                        #{e}
                      </span>
                    ))}
                  </div>
                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="mt-2.5 inline-block break-all text-[13px] font-bold text-[#4f46e5]">
                    Kaynağa git ↗
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
