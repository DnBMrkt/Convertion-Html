# Panduan memakai HTML2VIDEO STUDIO hanya dengan HP Android

Kamu tidak perlu laptop/PC dan tidak perlu memasang Node.js atau FFmpeg di HP. Karena mesin Chromium + FFmpeg cukup berat, **Cloud Rendering dijalankan di server internet**, sedangkan HP dipakai untuk mengelola proyek dan mengunduh video.

## Bagian A — Simpan source code

1. Unduh `html2video-studio-android-repaired.zip` dari chat ini.
2. Simpan di folder **Download** HP.
3. Jangan mencoba membuka `index.html` langsung dari ZIP atau file manager. Browser biasanya membatasi JavaScript module dan resource lokal dari `file://`.

## Bagian B — Siapkan repository memakai browser HP

Cara ini memakai GitHub dan Codespaces melalui Chrome Android. Tampilan situs mungkin lebih mudah dipakai dengan opsi **Situs desktop** pada menu Chrome.

1. Buka `https://github.com` dan masuk atau buat akun.
2. Buat repository baru, misalnya `html2video-studio`.
3. Di repository, pilih **Add file → Upload files**, lalu unggah ZIP yang tadi diunduh. Commit file ZIP tersebut.
4. Buka tab **Code → Codespaces → Create codespace on main**. Fitur Codespaces bergantung pada kuota/akses akun GitHub.
5. Setelah editor Codespaces terbuka, buka Terminal dan jalankan:

   ```bash
   unzip html2video-studio-android-repaired.zip
   cp -a html2video-studio/. .
   rm -rf html2video-studio html2video-studio-android-repaired.zip
   git add -A
   git commit -m "Add HTML2VIDEO STUDIO source"
   git push
   ```

   Jika GitHub membuat file README awal, perintah `cp` akan menambahkan source aplikasi ke repository tersebut.

## Bagian C — Deploy server rendering

1. Buka penyedia hosting yang mendukung **Dockerfile**, Chromium/Playwright dan proses FFmpeg. Contohnya layanan Web Service berbasis Docker. Periksa apakah paket yang kamu pilih mengizinkan Docker; beberapa paket gratis hanya mendukung static site atau runtime tertentu.
2. Hubungkan akun GitHub dan pilih repository `html2video-studio`.
3. Pilih deployment dari `Dockerfile` di root repository.
4. Jika diminta, isi environment variable:
   - `MAX_UPLOAD_BYTES` = `52428800`
   - `JOB_TTL_MS` = `3600000`
5. Deploy dan tunggu build selesai. Build pertama bisa cukup lama karena mengunduh dependency dan menyiapkan Chromium.
6. Buka alamat HTTPS yang diberikan hosting, lalu tambahkan `/api/health`.

   Server sehat akan membalas JSON dengan `"status":"ok"` dan capability `ffmpeg`, `ffprobe`, `playwrightChromium` bernilai `true`. Jika `degraded`, jangan mulai render; periksa log build/deploy hosting.

## Bagian D — Pakai dari Android

1. Buka alamat HTTPS aplikasi di Chrome Android.
2. Masuk ke **Converter → Choose project**.
3. Pilih file HTML atau ZIP proyek. Untuk ZIP, gunakan ZIP biasa dengan entry HTML seperti `index.html`.
4. Tunggu preview selesai dimuat.
5. Pilih mesin:
   - **Local + WebM:** untuk proyek yang punya Canvas. Local mode menggabungkan beberapa Canvas yang terlihat dan mencoba mengambil audio internal yang diekspos browser.
   - **Cloud + MP4/WebM:** untuk komposisi DOM/CSS/SVG penuh, atau saat Local tidak didukung. Cloud dapat mencampur file narration dan music yang dipilih di panel Audio Tracks.
6. Tekan Start Rendering dan biarkan Chrome tetap di depan selama Local Rendering. Jangan pindah aplikasi atau mematikan layar saat render berlangsung.
7. Putar hasil di preview output, lalu tekan Download video.

## Batasan yang perlu diketahui

- Local mode bukan screen recorder seluruh halaman. Teks DOM, CSS-only animation, SVG di luar Canvas dan overlay HTML biasa tidak otomatis ikut direkam. Gunakan Cloud untuk proyek seperti itu.
- Android dapat menangguhkan timer, `requestAnimationFrame`, audio dan MediaRecorder ketika tab berada di latar belakang atau mode hemat daya aktif.
- Local MP4 tidak tersedia; pilih WebM. MP4 H.264 dibuat oleh FFmpeg di server.
- Cloud mode merekam visual viewport Chromium. Audio internal yang dibuat langsung oleh HTML/Web Audio belum otomatis masuk ke Cloud recording; unggah narration/music secara terpisah jika diperlukan.
- AudioContext pada Android bisa membutuhkan interaksi pengguna. Jika audio tidak terdeteksi, ketuk tombol Play di dalam preview lalu ulangi render.
- Proyek yang memerlukan CDN, API online atau font eksternal bisa gagal di Cloud karena request jaringan proyek diblokir secara default.
- 1440p/4K, 60 FPS dan durasi panjang memerlukan server dengan RAM/CPU cukup. Jangan gunakan paket hosting kecil untuk render berat.
- Hosting Docker dapat berbayar. Periksa biaya dan batas penggunaan sebelum deploy.

Kalau belum punya akun GitHub/Codespaces atau hosting Docker, jangan membayar layanan dulu; kamu bisa meminta panduan langkah demi langkah sesuai halaman yang tampil di HP.
