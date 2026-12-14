# Kaze Anime Web

Antarmuka web untuk menjelajahi anime subtitle Indonesia lewat
[Kaze Anime API](https://github.com/Panz-08/Kaze-Anime-API). Frontend-nya statis
(HTML, CSS, JavaScript), sementara API key disimpan di proxy server agar tidak
pernah sampai ke browser.

## Fitur

- Pemilih sumber data: **Otakudesu**, **Kuramanime**, dan **AnimeKu**.
- Beranda berisi daftar ongoing dan completed dari sumber yang sedang dipilih.
- Daftar ongoing/completed dengan pagination.
- Pencarian anime.
- Jadwal rilis, daftar genre, dan direktori A–Z (tergantung dukungan sumber).
- Detail anime, daftar episode, pilihan server streaming, dan link download.
- Player video: halaman embed diubah menjadi file `.mp4` langsung, sedangkan
  stream `.m3u8` diputar dengan HLS.js. Kalau server memakai player yang tidak
  bisa diekstrak, web menampilkan player embed atau tombol buka di tab baru.
- Pilihan sumber disimpan di `localStorage`, jadi tidak perlu dipilih ulang
  setiap kali membuka halaman.
- Layout responsif untuk desktop dan mobile.

## Multi-provider

Sejak API mendukung beberapa sumber, web ini juga bisa berpindah sumber lewat
menu **Sumber** di kanan atas. Tiap provider punya keterbatasan sendiri:

| Fitur | Otakudesu | Kuramanime | AnimeKu |
| --- | --- | --- | --- |
| Beranda, ongoing, completed | ya | ya | ya |
| Pencarian | ya | ya | ya |
| Detail anime dan episode | ya | ya | ya |
| Jadwal rilis | ya | belum | belum |
| Daftar genre | ya | ya | belum |
| Genre per ID | ya | ya | ya |
| Direktori A–Z | ya | belum | belum |
| Streaming langsung | ya | belum | iframe |

Menu yang belum didukung otomatis dinonaktifkan saat provider diganti. API juga
membalas `501 PROVIDER_UNSUPPORTED` untuk endpoint tersebut, jadi tampilan dan
API tidak saling bertentangan.

Beberapa hal yang perlu diketahui:

- **ID berbeda antarprovider.** Episode `5240-1` hanya ada di Kuramanime,
  sedangkan `pysren-episode-8-sub-indo` hanya ada di Otakudesu. Karena itu,
  berpindah provider saat sedang membuka detail anime atau episode akan
  mengembalikan kamu ke beranda. Ini disengaja supaya tidak menampilkan error
  `NOT_FOUND` yang membingungkan.
- **Sumber bisa diblokir.** Kalau sumber menolak IP server, API membalas `502
  SOURCE_BLOCKED`. Web menampilkan kode itu beserta tombol untuk mencoba
  provider lain. `/health` tetap `200` karena tidak mengambil halaman sumber.
- **Provider yang belum punya streaming** tetap menampilkan daftar episode dan
  informasi lain. Player hanya memberi keterangan bahwa tautan video belum
  tersedia.

## Cara kerja player

API Otakudesu mengembalikan URL **halaman embed** (desustream, filedon, vidhide),
bukan file video. Menaruh URL itu langsung di `<video src>` selalu menghasilkan
error:

> No video with supported format and MIME type found.

Karena itu web memakai endpoint `/api/video-resolve` untuk:

1. Mengambil HTML halaman embed.
2. Mengekstrak URL media langsung (`.mp4` atau `.m3u8`).
3. Memutarnya dengan `<video>` biasa, atau HLS.js untuk `.m3u8`.

AnimeKu biasanya mengirim satu URL embed (misalnya putarin). Kalau URL itu tidak
bisa diekstrak, web langsung menampilkan player embed-nya. Kuramanime belum
mengirim tautan streaming, jadi bagian player hanya berisi keterangan.

## Menjalankan lokal

Butuh Node.js 18+.

```bash
npm install
cp .env.example .env
```

Isi `.env`:

- `KAZE_API_URL`: alamat API Kaze, tanpa `/api` di akhir.
  Contoh: `https://kaze-anime-api.vercel.app`.
- `KAZE_API_KEY`: nilai yang **sama** dengan `KAZE_API_KEY` di project API.
  Kalau berbeda, endpoint data akan membalas `401 UNAUTHORIZED`.
- `PORT`: port web lokal, default `5173`.

Jalankan API Kaze (lihat repo API, biasanya di `http://localhost:3000`), lalu:

```bash
npm run dev
```

Buka `http://localhost:5173`. Kalau API lokal tidak memakai API key, kosongkan
`KAZE_API_KEY` di `.env` web.

Untuk memakai API production dari lokal, isi `KAZE_API_KEY` dengan nilai
production. Jangan menaruh nilai itu di `public/app.js` atau variabel yang
diawali `VITE_`; keduanya bisa dibaca browser.

## Deploy ke Vercel

1. Import repo ini di Vercel.
2. Pilih **Framework Preset: Other** (jangan Vite/Express).
3. Biarkan Build Command, Output Directory, dan Install Command kosong.
   `vercel.json` sudah menyetel `outputDirectory: "public"`.
4. Tambahkan Environment Variables:

   ```
   KAZE_API_URL=https://nama-project-api.vercel.app
   KAZE_API_KEY=string-acak-minimal-16-karakter
   ```

   `KAZE_API_URL` **tanpa** akhiran `/api`. Nilai `KAZE_API_KEY` harus sama
   dengan yang dipakai project API.

5. Deploy. Vercel akan menyajikan `public/` sebagai situs statis dan menjalankan
   `api/index.js` sebagai proxy.
6. Buka `https://nama-project-web.vercel.app`.

### Deploy API-nya

Web ini membutuhkan API yang sudah jalan. Ikuti panduan di
[Kaze-Anime-API](https://github.com/Panz-08/Kaze-Anime-API#deploy-ke-vercel),
lalu masukkan URL API tersebut ke `KAZE_API_URL` di project web dan redeploy.

Kalau `/health` balas `200` tetapi endpoint data balas `503` dengan kode
`UNAVAILABLE`, artinya `KAZE_API_KEY` belum diisi di project **API** (atau
panjangnya kurang dari 16 karakter). Isi variabel itu, redeploy API, lalu isi
nilai yang sama di project **web**.

## Deployment aktif

- Web: **https://kaze-anime-web.vercel.app**
- API: **https://kaze-anime-api.vercel.app**
- Repo web: **https://github.com/Panz-08/kaze-anime-web**

Keduanya berada di tim Vercel `panz-projects`. `KAZE_API_KEY` disimpan sebagai
Environment Variable, bukan di repo.

### Mengganti API key nanti

Jalankan dari masing-masing folder project:

```bash
# Di project API
vercel env rm KAZE_API_KEY production
vercel env add KAZE_API_KEY production --sensitive

# Di project web, isi nilai yang sama
vercel env rm KAZE_API_KEY production
vercel env add KAZE_API_KEY production --sensitive

# Deploy ulang keduanya
cd ../kaze-anime-api && vercel --prod
cd ../kaze-anime-web && vercel --prod
```

`KAZE_API_URL` di project web tidak perlu diubah selama domain API tetap
`https://kaze-anime-api.vercel.app`.

## Struktur

```
public/index.html   halaman utama + pemilih sumber
public/app.js       router kecil, tampilan, dan pemanggilan API
public/style.css    tampilan desktop dan mobile
api/index.js        Vercel Function: proxy API + resolver video
lib/stream.js       ekstraktor URL video dari halaman embed
server.js           server Express untuk lokal
vercel.json         rewrite /api/* ke api/index.js
```

## Keamanan

- API key hanya ada di server (`.env` lokal atau Environment Variables Vercel)
  dan diteruskan lewat header `x-api-key`.
- Proxy hanya meneruskan path `/api/*`; static file disajikan dari `public/`.
- Resolver video menolak URL non-http(s) dan alamat internal (localhost,
  `10.x`, `192.168.x`, dan sejenisnya).
- Jangan menaruh `KAZE_API_KEY` di JavaScript frontend.

## Catatan

Sumber data adalah situs pihak ketiga yang bisa berubah kapan saja. Parser dan
domain bisa pindah, dan sebagian sumber memblokir IP datacenter seperti Vercel.
Kalau satu provider error, coba provider lain lewat menu **Sumber**; tidak semua
gangguan berasal dari web ini.
