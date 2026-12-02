/** Peri yüklenirken iskelet (boş beyaz ekran yerine). */
export default function Yukleniyor() {
  return (
    <div className="peri fixed inset-0 z-[150] overflow-hidden">
      <div className="h-[76px] bg-[var(--p-lacivert)]" />
      <div className="mx-auto max-w-4xl px-4 pt-4">
        <div className="peri-iskelet h-7 w-32" />
        <div className="mt-4 flex gap-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="peri-iskelet h-9 w-24" />
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="peri-iskelet h-72" />
          ))}
        </div>
      </div>
    </div>
  );
}
