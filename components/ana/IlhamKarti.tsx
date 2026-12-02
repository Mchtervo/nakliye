import { ilhamFikirleri } from "@/lib/ilham";

function son24<T extends { tarih: string }>(l: T[]): T[] {
  const s = Date.now() - 24 * 3600e3;
  return l.filter((f) => new Date(f.tarih).getTime() >= s);
}

/** Ana sayfa (yalnız yönetici): İlham Perisi'nin son 24 saati — tek dokunuşla uygulamaya. */
export default async function IlhamKarti() {
  const tum = await ilhamFikirleri().catch(() => []);
  if (tum.length === 0) return null;
  const yeni = son24(tum);
  const one = [...(yeni.length ? yeni : tum)].sort((a, b) => b.fayda - a.fayda).slice(0, 3);
  return (
    <a
      href="/peri"
      className="block rounded-[1.4rem] p-4 text-white shadow-[var(--a-golge)]"
      style={{ background: "linear-gradient(135deg, #1e1b4b, #4f46e5 60%, #f59e0b)" }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-[#fde68a]">💡 İlham Perisi</p>
        <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] font-extrabold">{yeni.length} yeni · 24 saat</span>
      </div>
      <ul className="mt-2 space-y-1.5">
        {one.map((f) => (
          <li key={f.id} className="text-[14px] font-bold leading-snug">
            ✨ {f.baslik}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12.5px] font-bold text-[#fde68a]">Hepsini gör →</p>
    </a>
  );
}
