# RED MESA — Gece Vardiyası

Web tarayıcısında çalışan, masaüstü ve mobil dokunmatik kontrolleri olan low-poly retro korku prototipi. Kaynak arşivdeki harita ve karakter OBJ modelleri `public/assets` altına kopyalanmıştır. OBJ vertex renkleri korunur.

## Çalıştırma

```bash
npm install
npm run dev
```

Masaüstünde ekrana tıklayıp fare kilidini açın; WASD ile yürüyün, fareyle bakın, E ile yakındaki nesneleri inceleyin. Telefonda ekranın sağını sürükleyerek bakın; soldaki yön tuşlarını kullanın.

## İlk dilim

- Gece atmosferi, sis, el feneri, CRT tarama çizgileri ve hafif film greni
- Çöl otoyolu, istasyon dışı, pompa, tabela, tezgâhtar ve basit hikâye etkileşimleri
- Web ve mobil tarayıcıya uygun input/UI, fare bakışı düzeltmesi, yürüyüş kamera salınımı, düşük çözünürlüklü piksel görünümü ve sürükleyerek döndürülebilen Gül karakter inceleme paneli
- Kaynak OBJ’ler: Gül ve kasiyer. Mert ile Kızıl için Blender üretim betikleri `tools/` içinde; daha sonra animasyon rig’i/GLB üretimi yapılabilir.

Bu henüz çevrimiçi çok oyunculu veya Android mağaza paketi içermez. Bunlar sonraki geliştirme aşamalarında bağlanacak.

## Browser build

After the first GitHub Pages deployment, play at: https://joxer1.github.io/red-mesa-nightfall/

Every push to `main` builds and publishes the site automatically. Refresh that page after deployment completes to load the latest version.
