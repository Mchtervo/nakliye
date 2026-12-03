/** Sunucuda Facebook girişi (noVNC ile patron girer): DISPLAY=:99 npm run -s ts -- scripts/fb-uzak-giris.ts */
import { fbUzakGiris } from "@/lib/kaynaklar/facebook";

fbUzakGiris()
  .then((r) => {
    console.log(r.ok ? "TAMAM" : "OLMADI", r.mesaj);
    process.exit(r.ok ? 0 : 1);
  })
  .catch((e) => {
    console.log("HATA", String(e).slice(0, 300));
    process.exit(1);
  });
