# Arahan untuk Claude Code — Cut Sempoi v1.0.0

Bertindak sebagai jurutera aplikasi dan QA. Dalam repositori Cut Sempoi, sahkan masalah di bawah, tambah ujian yang menunjukkan kegagalan, baiki punca dalam kod, jalankan semula ujian dan serahkan perubahan serta bukti. Jawab dalam Bahasa Melayu. Kekalkan reka bentuk, data sedia ada dan pemprosesan media tempatan. Jangan tambah telemetri, hantar media, padam projek pengguna atau deploy ke produksi. Jika repositori tiada, minta lokasi atau arkib kod dan nyatakan ujian yang boleh dibuat setakat itu.

## Bukti awal

Rujukan https://cut-sempoi.web.app/ dan QA-100.csv. Setiap blok 25 kes menguji 24 alat mengikut turutan Toolbox, kemudian dialog Create. Saiz dalam piksel ialah 320×640, 390×844, 768×1024 dan 1366×768. Ujian akhir menggunakan 100 tab baharu dalam satu profil pelayar, maksimum lima serentak. Ujian awal satu tab dan percubaan penentukuran dikecualikan daripada CSV. Semua 96 tajuk alat berjaya dibuka. Setiap saiz mencatat 20 lulus dan 5 gagal. Ini ujian navigasi dan fokus sahaja. Jangan anggap kadar gagal ini mewakili pengguna sebenar, prestasi pelayan atau kejayaan eksport.

## Langkah kerja

1. Baca arahan projek, periksa status Git dan kenal pasti pengurus pakej daripada lockfile. Catat commit dan arahan build, lint, typecheck serta ujian tersedia. Jangan timpa kerja lain. Gunakan profil ujian kosong pada localhost atau staging. Periksa penghalaan, komponen dialog, terjemahan dan storan sebenar sebelum memilih penyelesaian.
2. Jalankan ujian asas sebelum perubahan. Simpan tangkap layar dan trace kegagalan dengan data sintetik. Bezakan masalah aplikasi, masalah persekitaran dan ralat skrip. Tunggu skrin pembukaan hilang dan tajuk destinasi kelihatan. Elakkan sleep tetap. Jika gagal diulang, laporkan bukti dan jangan teka punca.
3. Baiki dua kumpulan utama dahulu. Buat perubahan kecil dan tambah ujian regresi bagi setiap pembaikan.

### A. Back hilang konteks asal — 16 kegagalan

Dari Home pilih All 24, pilih Video Compressor, Video Converter, Photo Compressor atau Photo Converter. Tunggu tajuk alat dan klik Back dalam aplikasi. Keempat-empatnya membuka Home. Dua puluh alat lain kembali ke Editing Toolbox. ID awal 001, 002, 014, 015 berulang dengan tambahan 25, 50 dan 75.

Bandingkan pengendali Back empat alat tersebut dengan Photo Resizer. Gunakan mekanisme navigasi bersama yang menyimpan halaman asal dan kedudukan skrol. Kembali ke Toolbox jika dibuka dari Toolbox, ke Home jika melalui pintasan Home. Untuk pautan terus tanpa sejarah dalaman, gunakan destinasi dalaman yang munasabah. Elakkan gelung sejarah atau keluar laman secara tidak sengaja. Uji Back aplikasi, Back pelayar, Forward, muat semula dan dua laluan masuk secara berasingan. Uji semua 24 alat.

### B. Fokus keluar daripada Create — 4 kegagalan

CS025, CS050, CS075 dan CS100. Klik + Create di Home dan tekan Tab sekali. Fokus jatuh ke Exports di belakang dialog. Quick Cuts turut menunjukkan masalah serupa dalam semakan terdahulu, dengan fokus pada Back.

Gunakan dialog modal asli atau komponen aksesibiliti projek. Alih fokus ke kawalan sesuai ketika dibuka, jadikan latar tidak interaktif, pastikan Tab dan Shift+Tab berputar di dalam dialog. Escape menutup dialog teratas sahaja. Pulihkan fokus kepada pencetus jika masih wujud, atau sasaran logik pada halaman baharu. Uji Enter, Space, Close, Escape dan pembukaan berulang. Pastikan Exports tidak boleh diaktifkan dari belakang. Uji dengan input keyboard sebenar tanpa memaksa fokus kembali kepada pencetus selepas dialog dibuka.

## Semakan tambahan di luar 100 kes

- Pada 320px semak ikon + pada kad projek video dan foto. Asingkan ruang ikon daripada teks supaya 60 fps dan Full resolution boleh dibaca. Uji bahasa BM dan EN, zum 200% serta skrol hingga elemen terakhir. Pastikan footer terapung tidak menghalang kawalan.
- Tukar Settings kepada Bahasa Melayu. Semak Home, Storage, Privacy, navigasi, mesej ralat, dialog dan label pembaca skrin. Guna kamus sedia ada, terjemah keseluruhan ayat termasuk unit dan bilangan. Pastikan pilihan kekal selepas reload.
- Semak bacaan 0 B sementara storan dikira. Bezakan belum siap, kosong dan gagal. Papar status menunggu sehingga anggaran diterima. Semak label Quality berganda dalam Photo Resizer.
- Bezakan cadangan UX seperti arahan import dan butang cipta projek pada My Exports kosong daripada kecacatan fungsi.

## Ujian semula yang mesti dibina dan dijalankan

Gunakan Playwright atau rangka kerja setara. Baca QA-100.csv sebagai matriks jika tersedia. Jika tiada, ambil 24 nama daripada Toolbox versi asas, bekukan senarai dan tambah Create. Jana ID CS001 hingga CS100 mengikut empat saiz di atas. Gunakan satu browser context bersih setiap ID, sehingga lima pekerja pada localhost. Tutup context selepas setiap kes. Jangan jalankan ujian beban di laman awam.

Untuk alat, buka Home → All 24 → nama alat, sahkan tajuk tepat, klik Back aplikasi, tunggu sama ada Home atau Toolbox dan sahkan Toolbox. Untuk Create, buka dialog, tekan Tab, sahkan elemen aktif berada dalam dialog. Jangan gunakan keputusan lama sebagai hasil baharu. Simpan ID, saiz, jangkaan, pemerhatian, tempoh, status dan fail bukti. Laporkan percubaan pertama dan ulangan secara berasingan. Jalankan juga semakan berasingan di Chromium, Firefox dan WebKit jika tersedia. Nyatakan enjin yang tidak dapat diuji.

## Ujian media tambahan yang belum dijalankan

Gunakan klip sintetik 10 saat 1280×720 30 fps dengan audio dan penanda serentak, satu PNG telus, satu JPG menegak dan satu fail rosak. Uji import, trim 2–7 saat, undo/redo, simpan, buka semula dan eksport. Mainkan fail sebenar dan sahkan resolusi, tempoh sekitar 5 saat, audio dan penyegerakan menggunakan ffprobe serta pemeriksaan penanda. Semak foto mengekalkan nisbah dan ketelusan bagi format yang menyokongnya. Cuba batal, cuba semula, klik eksport dua kali, kuota simulasi penuh dan codec tidak tersedia. Pastikan tiada hasil berganda, projek asal tidak rosak dan ralat boleh dipulihkan. Label fungsi yang tidak wujud atau tidak disokong dengan tepat.

## Syarat penyerahan

Sasarkan 100/100 untuk matriks asal, semua ujian regresi baharu lulus dan tiada regresi build. Jangan longgarkan assertion untuk mencapai sasaran. Laporkan PASS, FAIL, BLOCKED dan SKIPPED secara berasingan. Sertakan ringkasan sebelum dan selepas, punca sebenar dengan fail dan baris, senarai perubahan, arahan satu langkah untuk ulang ujian, CSV baharu, bukti kegagalan, risiko baki dan cara undur perubahan. Nyatakan sama ada sedia untuk semakan keluaran. Jangan dakwa semua bug selesai jika skop belum diuji.

## Skrip permulaan yang dilampirkan

Salin cut-sempoi.spec.cjs dan QA-100.csv bersama ke folder tests dalam repo yang menyediakan @playwright/test. Skrip ini menggunakan fixture page lalai Playwright yang mengasingkan konteks setiap kes. Ia menyasarkan UI bahasa Inggeris dan hanya menerima pelayan tempatan. Pastikan pelayan pembangunan berjalan. Contoh PowerShell berikut mengandaikan port 5173 dan konfigurasi satu projek Chromium. Laraskan mengikut repo.

    $env:CUT_URL = "http://localhost:5173"
    npx playwright test tests/cut-sempoi.spec.cjs --workers=5 --retries=0 --trace=retain-on-failure --reporter=list,html

Jika konfigurasi ada beberapa projek, pilih satu dengan --project mengikut nama sebenar bagi satu pusingan 100 kes. Skrip ini telah disemak sintaks sahaja. Tambah laporan CSV, ujian tambahan dan penyesuaian untuk repo sebenar. Kekalkan CSV asal sebagai bukti.
