import type { AiVerim } from "@/lib/ai/verim";

const usd = (mikro: number) => `$${(mikro / 1_000_000).toFixed(mikro < 100_000 ? 3 : 2)}`;
const yuzde = (o: number) => `%${Math.round(o * 100)}`;
const renk = (o: number) => (o >= 0.9 ? "text-[#15803d]" : o >= 0.75 ? "text-[#b45309]" : "text-[#dc2626]");

/** Yönetim → Sistem: ilan okuma maliyeti, önbellek tasarrufu ve gece doğruluk testi. */
export default function AiVerimKarti({ v }: { v: AiVerim }) {
  const enCok = Math.max(1, ...v.gunler.map((g) => g.maliyetMikro));
  return (
    <section aria-labelledby="s-verim">
      <h2 id="s-verim" className="ana-baslik px-1">
        Yapay zekâ verimi <span className="text-[13px] font-semibold text-[var(--a-ikincil)]">· ilan okuma, son 7 gün</span>
      </h2>
      <div className="rp-kart mt-2 space-y-3 px-4 py-3.5">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            ["Toplam", usd(v.toplamMikro), "7 günde"],
            ["Günlük ort.", usd(v.toplamMikro / Math.max(1, v.gunler.length)), "gün başı"],
            ["1000 mesaj", v.binMesajMikro === null ? "—" : usd(v.binMesajMikro), "okunan mesaj başı"],
          ].map(([ad, deger, alt]) => (
            <div key={ad} className="rounded-xl bg-[#f6f7fb] py-2">
              <span className="block text-[11.5px] text-[var(--a-ikincil)]">{ad}</span>
              <span className="block text-[15px] font-extrabold tabular-nums">{deger}</span>
              <span className="block text-[10.5px] text-[var(--a-ikincil)]">{alt}</span>
            </div>
          ))}
        </div>

        <ul className="space-y-1">
          {v.gunler.map((g) => (
            <li key={g.gun} className="grid grid-cols-[2.6rem_1fr_auto] items-center gap-2 text-[12px]">
              <span className="text-[var(--a-ikincil)]">{g.gun}</span>
              <span className="block h-[7px] overflow-hidden rounded-full bg-[#eceef6]">
                <span className="block h-full rounded-full bg-[#6d74ff]" style={{ width: `${(g.maliyetMikro / enCok) * 100}%` }} />
              </span>
              <span className="tabular-nums">
                <b>{usd(g.maliyetMikro)}</b> · {g.mesaj.toLocaleString("tr-TR")} mesaj
              </span>
            </li>
          ))}
        </ul>

        <div className="rounded-xl border border-[var(--a-cizgi)] px-3 py-2.5">
          <p className="text-[13px] font-bold">Önbellek</p>
          {v.onbellekOrani === null ? (
            <p className="text-[12.5px] text-[var(--a-ikincil)]">Ölçüm yeni başladı; ilk sonuçlar birkaç saat içinde gelir.</p>
          ) : (
            <p className="text-[12.5px] text-[var(--a-ikincil)]">
              Girdinin <b className={renk(v.onbellekOrani)}>{yuzde(v.onbellekOrani)}</b>&apos;i önbellekten okundu (onda bir fiyat). Tasarruf: <b>{usd(v.onbellekTasarrufMikro)}</b>
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[var(--a-cizgi)] px-3 py-2.5">
          <p className="text-[13px] font-bold">Okuma doğruluğu</p>
          {!v.dogruluk ? (
            <p className="text-[12.5px] text-[var(--a-ikincil)]">Her gece dünkü ilanlardan 25 tanesi güçlü modele baştan okutulup karşılaştırılır. İlk sonuç yarın sabah.</p>
          ) : (
            <>
              <p className="text-[11.5px] text-[var(--a-ikincil)]">
                {new Date(v.dogruluk.tarih).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })} · {v.dogruluk.ornek} ilan güçlü modelle karşılaştırıldı
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[12.5px] sm:grid-cols-3">
                {v.dogruluk.alanlar.map((a) => (
                  <span key={a.ad} className="flex justify-between gap-2">
                    <span className="text-[var(--a-ikincil)]">{a.ad}</span>
                    <b className={`tabular-nums ${renk(a.dogru / a.toplam)}`}>
                      {yuzde(a.dogru / a.toplam)} <span className="font-medium text-[var(--a-ikincil)]">({a.dogru}/{a.toplam})</span>
                    </b>
                  </span>
                ))}
              </div>
              {v.dogruluk.hatalar.length > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-[12.5px] font-semibold text-[var(--a-indigo)]">Yanlış okunanlar ({v.dogruluk.hatalar.length})</summary>
                  <ul className="mt-1 space-y-1">
                    {v.dogruluk.hatalar.map((h, i) => (
                      <li key={i} className="text-[12px]">
                        <b>{h.rota}</b> · {h.alan}: bizde <span className="text-[#dc2626]">{h.kayitli}</span>, doğrusu <span className="text-[#15803d]">{h.dogrusu}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </div>

        <div className="rounded-xl border border-[var(--a-cizgi)] px-3 py-2.5">
          <p className="text-[13px] font-bold">Yanlış elenen ilanlar</p>
          {!v.eleme ? (
            <p className="text-[12.5px] text-[var(--a-ikincil)]">Her gece elenen mesajlardan bir kısmı güçlü modele baştan okutulur; içinde hattımızda tır yükü olan kaçmış mı bakılır. İlk sonuç yarın sabah.</p>
          ) : (
            <>
              <p className="text-[11.5px] text-[var(--a-ikincil)]">
                {new Date(v.eleme.tarih).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })} · dün elenen {v.eleme.elenen} mesajdan {v.eleme.bakilan} tanesine bakıldı
              </p>
              <p className="mt-1 text-[12.5px]">
                <b className={renk(v.eleme.bakilan ? 1 - v.eleme.yanlis / v.eleme.bakilan : 1)}>{v.eleme.yanlis}</b> tanesinde hattımızda tır yükü vardı (kaçan)
              </p>
              {v.eleme.sebepler.some((s) => s.yanlis > 0) && (
                <ul className="mt-1 space-y-0.5 text-[12px]">
                  {v.eleme.sebepler.filter((s) => s.yanlis > 0).map((s) => (
                    <li key={s.ad} className="flex justify-between gap-2">
                      <span className="text-[var(--a-ikincil)]">{s.ad}</span>
                      <b className="tabular-nums">{s.yanlis}/{s.bakilan}</b>
                    </li>
                  ))}
                </ul>
              )}
              {v.eleme.yanlislar.length > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-[12.5px] font-semibold text-[var(--a-indigo)]">Kaçan ilanlar ({v.eleme.yanlislar.length})</summary>
                  <ul className="mt-1 space-y-1">
                    {v.eleme.yanlislar.map((y, i) => (
                      <li key={i} className="text-[12px]">
                        <b>{y.rota}</b> · <span className="text-[var(--a-ikincil)]">{y.sebep}</span> — {y.metin}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {v.elemeKalip && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-[12.5px] font-semibold text-[var(--a-indigo)]">Haftalık öğrenilen kalıplar</summary>
                  <p className="mt-1 whitespace-pre-line text-[12px]">{v.elemeKalip}</p>
                </details>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
