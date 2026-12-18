import { PrismaClient } from "@prisma/client";

/**
 * Ana şema istemcisi (yönetici verisi + üye hesapları). Uygulama kodu
 * `@/lib/prisma`yı kullanır; bunu yalnız üye hesabı / şema işleri kullanır.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; uyeIstemcileri?: Map<number, PrismaClient> };

function istemci(url?: string): PrismaClient {
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    ...(url ? { datasources: { db: { url } } } : {}),
  });
}

/**
 * Web sunucusu (Next) için oturum havuzu (5432): pgbouncer modunda (6543) her
 * sorgu ~290 ms sürüyordu (hazır sorgu önbelleği yok, birkaç gidiş-dönüş);
 * oturum modunda ~60 ms. Sayfa açılışı 5 kat hızlanır. Yalnız web süreci
 * kullanır (NEXT_RUNTIME); okuyucular/cron 6543'te kalır. Supavisor oturum
 * havuzu küçük olduğu için bağlantı sayısı düşük tutulur.
 * Kapatmak için .env'de WEB_DB_OTURUM=0 + pm2 restart.
 */
export function webOturumUrl(limit: number): string | undefined {
  if (!process.env.NEXT_RUNTIME || process.env.WEB_DB_OTURUM === "0") return undefined;
  const d = process.env.DIRECT_URL;
  if (!d || !/:5432\//.test(d)) return undefined;
  const u = new URL(d);
  u.searchParams.delete("pgbouncer");
  u.searchParams.set("connection_limit", String(limit));
  u.searchParams.set("pool_timeout", "20");
  return u.toString();
}

export const anaPrisma = globalForPrisma.prisma ?? istemci(webOturumUrl(7));
// Netlify/serverless'ta da tek instance tutmaya çalış
globalForPrisma.prisma = anaPrisma;

/** Üye şeması adı (yerel denemede UYE_SEMA_ONEK ile ayrı ön ek: gerçek üye şemalarına karışmaz). */
export const uyeSemasi = (uyeId: number) => `${process.env.UYE_SEMA_ONEK || "uye_"}${uyeId}`;

/** Bağlantı adresine şema ekler (Prisma tablo adlarını bu şemayla niteler). */
export function semaliUrl(url: string, sema: string): string {
  const u = new URL(url);
  u.searchParams.set("schema", sema);
  return u.toString();
}

const uyeIstemcileri = (globalForPrisma.uyeIstemcileri ??= new Map());

/** Üyenin kendi şemasına bağlı istemci (süreç başına bir tane). */
export function uyeIstemcisi(uyeId: number): PrismaClient {
  let c = uyeIstemcileri.get(uyeId);
  if (!c) {
    // Web sürecinde oturum havuzu (hızlı, ama bağlantı sayısı sınırlı → üye başına 2)
    const web = webOturumUrl(2);
    const url = web ?? process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL yok");
    // Üye başına küçük havuz. pgbouncer'da 2 iken ana sayfanın eşzamanlı sorguları
    // sıraya girip 10 sn'de P2024 veriyordu (sorgu ~290 ms). Oturum havuzunda
    // sorgu ~60 ms olduğundan 2 yeter.
    const u = new URL(semaliUrl(url, uyeSemasi(uyeId)));
    if (!web) {
      u.searchParams.set("connection_limit", "5");
      u.searchParams.set("pool_timeout", "20");
    }
    c = istemci(u.toString());
    uyeIstemcileri.set(uyeId, c);
  }
  return c;
}
