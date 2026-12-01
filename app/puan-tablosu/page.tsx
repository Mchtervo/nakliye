import Link from "next/link";
import SoforAvatar from "@/components/arac/SoforAvatar";
import { PUAN, puanTablosu } from "@/lib/ayinElemani";

export const dynamic = "force-dynamic";

const MADALYA = ["🥇", "🥈", "🥉"];

export default async function PuanTablosuSayfasi() {
  const { satirlar, aylar, araclar } = await puanTablosu();
  const ad = (id: number | null) => (id == null ? "—" : (araclar[id]?.ad ?? "—"));

  return (
    <div className="ana">
    <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
      <div className="flex items-center gap-3">
        <Link href="/" className="rounded-full bg-white px-3 py-1.5 text-[13px] font-bold text-[#3730a3] shadow-[var(--a-golge)]">
          ‹ Ana sayfa
        </Link>
        <h1 className="text-[1.5rem] font-extrabold tracking-[-0.02em]">🏆 Puan tablosu</h1>
      </div>
      <p className="mt-2 text-[13px] text-[var(--a-ikincil)]">
        Her ay kâra göre: <b>1.</b> {PUAN.birinci} puan · <b>2.</b> {PUAN.ikinci} puan · <b>sonuncu (👸 prenses)</b> {PUAN.ucuncu} puan.
      </p>

      {satirlar.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-white p-4 text-[14px] shadow-[var(--a-golge)]">Henüz biten ay yok. İlk ayın sonunda tablo dolacak.</p>
      ) : (
        <ol className="mt-4 space-y-2.5">
          {satirlar.map((s, i) => (
            <li
              key={s.aracId}
              className="flex items-center gap-3 rounded-[1.3rem] bg-white p-3 shadow-[var(--a-golge)]"
              style={i === 0 ? { background: "linear-gradient(120deg, #fff7d6, #ffffff 60%)" } : undefined}
            >
              <span className="w-7 shrink-0 text-center text-[20px] font-black">{MADALYA[i] ?? i + 1}</span>
              <SoforAvatar foto={s.foto} ad={s.ad} boyut={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15.5px] font-extrabold">{s.ad}</span>
                <span className="block text-[12.5px] text-[var(--a-ikincil)]">
                  🥇 {s.birinci} kez · 🥈 {s.ikinci} kez · 👸 {s.ucuncu} kez
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[1.4rem] font-black leading-none text-[#4f46e5]">{s.puan}</span>
                <span className="text-[11px] font-bold uppercase text-[var(--a-ikincil)]">puan</span>
              </span>
            </li>
          ))}
        </ol>
      )}

      {aylar.length > 0 && (
        <>
          <h2 className="mt-8 text-[1.1rem] font-extrabold">Ay ay sonuçlar</h2>
          <ul className="mt-3 space-y-2">
            {aylar.map((a) => (
              <li key={a.ay} className="rounded-2xl bg-white p-3 shadow-[var(--a-golge)]">
                <p className="text-[12.5px] font-bold uppercase tracking-wider text-[var(--a-ikincil)]">{a.ayAdi}</p>
                <p className="mt-1 text-[14px]">
                  🥇 <b>{ad(a.birinci)}</b>
                  {a.ikinci != null && (
                    <>
                      {"  ·  "}🥈 {ad(a.ikinci)}
                    </>
                  )}
                  {a.ucuncu != null && (
                    <>
                      {"  ·  "}👸 {ad(a.ucuncu)}
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
    </div>
  );
}
