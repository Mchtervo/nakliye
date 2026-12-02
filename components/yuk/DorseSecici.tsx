"use client";

import { useTransition } from "react";
import { uyeDorseSec } from "@/app/uye-actions";

const SECENEKLER: { ad: string; kodlar: string[]; yalniz?: boolean }[] = [
  { ad: "Açık · Kapalı · Tenteli", kodlar: ["TENTELI", "KAPALI_KASA", "SAL_DORSE"] },
  // Yalnız açık dorse: açık / sal dorse yazan + tipini hiç yazmayan ("tır lazım") ilanlar; yalnız kapalı/tenteli isteyenler gelmez
  { ad: "Açık dorse", kodlar: ["SAL_DORSE"], yalniz: true },
  { ad: "Tüm Tır Dorseleri", kodlar: [] },
  { ad: "Frigo", kodlar: ["FRIGO"] },
  { ad: "Damper", kodlar: ["DAMPER"] },
  { ad: "Lowbed", kodlar: ["LOWBED"] },
];

function ayniSecimMi(mevcut: string[], hedef: string[]): boolean {
  if (hedef.length === 0) return mevcut.length === 0;
  if (mevcut.length !== hedef.length) return false;
  return hedef.every((k) => mevcut.includes(k));
}

export default function DorseSecici({ secili }: { secili: string[] }) {
  const [bekliyor, baslat] = useTransition();

  return (
    <div className="rounded-2xl bg-white px-3.5 py-2.5 shadow-[var(--a-golge)]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-bold text-[#3b4262]">🚛 Dorseni seç (tek dokunuş):</p>
        {bekliyor && <span className="text-[11.5px] font-semibold text-[var(--a-indigo)]">Güncelleniyor…</span>}
      </div>
      <div className="-mx-1 mt-1.5 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
        {SECENEKLER.map((s) => {
          const aktif = ayniSecimMi(secili, s.kodlar);
          return (
            <button
              key={s.ad}
              type="button"
              disabled={bekliyor}
              onClick={() =>
                baslat(async () => {
                  await uyeDorseSec(s.kodlar, Boolean(s.yalniz));
                })
              }
              className={`ana-cip !min-h-8 shrink-0 whitespace-nowrap !px-3 !text-[12.5px] disabled:opacity-60 ${
                aktif ? "" : "ana-cip-oneri"
              }`}
            >
              {aktif ? `✓ ${s.ad}` : s.ad}
            </button>
          );
        })}
      </div>
    </div>
  );
}
