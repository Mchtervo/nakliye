import Link from "next/link";
import type { ComponentProps } from "react";

/**
 * Peri bağlantısı: önceden yükleme (prefetch) KAPALI.
 * Peri sayfası dinamik ve ağır; bir sayfada ~50 bağlantı var. Varsayılan prefetch her açılışta ~90 sunucu
 * isteği atıp 3 çekirdekli VPS'i kuyruğa sokuyordu (ölçüm 13.12: tek istek 37 sn bekledi). Tıklayınca yüklenir.
 */
export default function PLink(p: ComponentProps<typeof Link>) {
  return <Link {...p} prefetch={false} />;
}
