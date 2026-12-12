import Link from "@/components/peri/PLink";
import type { ReactNode } from "react";
import { type WikiSayfa, wikiCoz } from "@/lib/ilhamWiki";

/** Satır içi: [[wiki bağlantısı]], [metin](link), çıplak https linkleri, **kalın**. */
function satirIci(metin: string, sayfalar: WikiSayfa[], anahtar: string): ReactNode[] {
  const desen = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s)<>]+)|\*\*([^*]+)\*\*/g;
  const l: ReactNode[] = [];
  let son = 0;
  let i = 0;
  for (const m of metin.matchAll(desen)) {
    if (m.index > son) l.push(metin.slice(son, m.index));
    const k = `${anahtar}-${i++}`;
    if (m[1]) {
      const hedef = wikiCoz(m[1].trim(), sayfalar);
      const yazi = m[2]?.trim() || hedef?.baslik || m[1].trim();
      l.push(
        hedef ? (
          <Link key={k} href={`/peri?s=konu&w=${hedef.yol}`} className="font-semibold text-[var(--p-vurgu)] underline decoration-dotted underline-offset-2">
            {yazi}
          </Link>
        ) : (
          <span key={k} className="font-semibold">
            {yazi}
          </span>
        )
      );
    } else if (m[3] || m[5]) {
      const url = m[4] ?? m[5];
      l.push(
        <a key={k} href={url} target="_blank" rel="noopener noreferrer" className="break-all text-[var(--p-vurgu)] underline underline-offset-2">
          {m[3] ?? url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)}
        </a>
      );
    } else if (m[6]) {
      l.push(
        <strong key={k} className="font-bold">
          {m[6]}
        </strong>
      );
    }
    son = m.index + m[0].length;
  }
  if (son < metin.length) l.push(metin.slice(son));
  return l;
}

/** Wiki sayfasını (markdown) sade biçimde gösterir; frontmatter atılır. */
export default function WikiMetin({ md, sayfalar }: { md: string; sayfalar: WikiSayfa[] }) {
  const govde = md.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const satirlar = govde.split("\n");
  const ogeler: ReactNode[] = [];
  let kod = false;
  satirlar.forEach((s, i) => {
    const k = `s${i}`;
    if (s.trim().startsWith("```")) {
      kod = !kod;
      return;
    }
    if (kod) {
      ogeler.push(
        <pre key={k} className="overflow-x-auto rounded bg-[var(--p-yuzey2)] px-2 text-[12.5px]">
          {s}
        </pre>
      );
      return;
    }
    const b = s.match(/^(#{1,4})\s+(.*)$/);
    if (b) {
      const boyut = b[1].length === 1 ? "text-[21px] mt-1" : b[1].length === 2 ? "text-[17px] mt-5" : "text-[15px] mt-4";
      ogeler.push(
        <p key={k} className={`font-extrabold tracking-[-0.01em] ${boyut}`}>
          {satirIci(b[2], sayfalar, k)}
        </p>
      );
      return;
    }
    const madde = s.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    if (madde) {
      ogeler.push(
        <p key={k} className="mt-1 flex gap-2 text-[14.5px] leading-relaxed" style={{ paddingLeft: Math.min(3, Math.floor(madde[1].length / 2)) * 14 }}>
          <span className="shrink-0 text-[var(--p-soluk)]">{/\d/.test(madde[2]) ? madde[2] : "•"}</span>
          <span className="min-w-0">{satirIci(madde[3], sayfalar, k)}</span>
        </p>
      );
      return;
    }
    if (s.startsWith(">")) {
      ogeler.push(
        <p key={k} className="mt-2 border-l-4 border-[var(--p-cizgi)] pl-3 text-[13.5px] text-[var(--p-soluk)]">
          {satirIci(s.replace(/^>\s?/, ""), sayfalar, k)}
        </p>
      );
      return;
    }
    if (!s.trim()) {
      ogeler.push(<div key={k} className="h-2" />);
      return;
    }
    ogeler.push(
      <p key={k} className="mt-1 text-[14.5px] leading-relaxed">
        {satirIci(s, sayfalar, k)}
      </p>
    );
  });
  return <div className="min-w-0 break-words">{ogeler}</div>;
}
