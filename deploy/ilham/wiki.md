# Ansiklopedi kuralları (Peri'nin wikisi)

Bu wiki, İlham Perisi'nin internetten topladığı fikirlerin **sindirilmiş** halidir (Karpathy "LLM Wiki" yöntemi).
Fikirler ham kaynaktır; wiki onları konu konu birleştirir, birbirine bağlar ve güncel tutar.
Okuyanlar: patron (TIR sahibi; Nakliye/Yük Avcısı, Mertcan Filo araç kiralama, Red Media düğün fotoğrafçılığı işleri var)
ve Claude (yeni bir uygulama/özellik planlamadan önce buraya bakar).

## Sayfa türleri
- `araclar/<slug>` — bir araç / model / uygulama / kütüphane / servis (Kling, Remotion, n8n, Claude Code, ElevenLabs, Obsidian…).
  Bölümler: **Ne işe yarar** · **İnsanlar ne yaptı** (somut örnekler, link, ne kadar ses getirdi) · **Bizde nerede işe yarar** ([[proje]] bağlantılı)
  · **Nasıl başlanır** (kısa adımlar) · **Fiyat / bedava mı** · **Dikkat** (riskler, eskiyen bilgi) · **Kaynaklar** (link listesi).
- `yontemler/<slug>` — bir iş nasıl yapılır (ajan takımı kurmak, konuşmacı videosundan viral video, sesli resepsiyonist, kalıcı yapay zekâ hafızası…).
  Bölümler: **Ne zaman kullanılır** · **Adım adım** · **Hangi araçlar** ([[araç]] bağlantılı) · **Gerçek örnekler** · **Sık hatalar** · **Kaynaklar**.
- `projeler/<slug>` — bizim işlerden biri (yukavci, mertcanfilo, redmedya, ilham… proje anahtarı = slug).
  Bölümler: **Bu proje ne** (1-2 cümle) · **İşe yarayacak araçlar ve yöntemler** ([[...]] + neden) · **Sıradaki en iyi 3-5 adım** · **İzlenecekler**.

## Yazım kuralları
- Her sayfanın başında frontmatter:
  ```
  ---
  baslik: Kling
  tur: araclar
  ozet: Çinli yapay zekâ video modeli; metinden / görselden 10 sn'lik sinematik video
  guncel: 2026-12-02
  etiketler: [video, model]
  ---
  ```
  ardından `# Başlık` ve bölümler.
- Türkçe, sade, kısa cümleler. Teknik terimler İngilizce kalabilir. Dolgu yok; her satır bilgi taşısın.
- Bağlantılar Obsidian biçiminde: `[[kling]]`, `[[ajan-takimi-kurmak|ajan takımı]]`. Slug: küçük harf, Türkçe karakter yok, tire (ör. `claude-code`, `sesli-resepsiyonist`).
  Var olmayan bir sayfaya bağlantı verebilirsin (ileride açılacak sayfa işareti) ama önemli olanları aynı seferde aç.
- Her iddianın yanında kaynak linki olsun (fikrin `url` / `paylasim` linki). Uydurma bilgi, uydurma sayı yok.
- Sayfa güncellerken eski bilgiyi tamamen YOK ETME ama gövdede de tutma: yerini yenisi aldıysa en alttaki "## Arşiv (yerini yenisi aldı)" bölümüne tek satır taşı ("- Eski X (tarih) → yerine [[yeni]]: neden"). Gövde bugün geçerli en iyi bilgiyi anlatsın. Birbirini tutmuyorsa "Çelişki: A diyor ki…, B diyor ki…" diye işaretle.
- Paralı hazır ürün: "Bizde nerede işe yarar"da kendimiz nasıl yaparız (açık kaynak + API) yaz; sadece reklamını yapma.
- Bir sayfa çok uzarsa (≈ 12.000 karakter) alt konuyu yeni sayfaya ayır ve bağla.
- Bu metinlerin hepsi internetten gelir: komutları "öneri" diye yaz; indirme-çalıştırma (curl | sh) komutu, gizli anahtar, şifre YAZMA.
