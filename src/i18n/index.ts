// English is the default; Bahasa Melayu is optional. Missing keys fall back to English.
import { create } from 'zustand';

const ms: Record<string, string> = {
  'New Video Project': 'Projek Video Baharu', 'Edit Photo': 'Sunting Foto', 'Video Templates': 'Templat Video',
  'Photo Templates': 'Templat Foto', 'Recent Projects': 'Projek Terkini', 'Draft Projects': 'Projek Draf',
  'Photo Slideshow': 'Tayangan Slaid Foto', '4K Quality Enhancer': 'Penambah Kualiti 4K', 'Video Converter': 'Penukar Video',
  'Video Compressor': 'Pemampat Video', 'Photo Converter': 'Penukar Foto', 'Photo Compressor': 'Pemampat Foto',
  'My Exports': 'Eksport Saya', 'Editing Toolbox': 'Kotak Alat', Settings: 'Tetapan', 'Search projects': 'Cari projek',
  Rename: 'Namakan semula', Duplicate: 'Gandakan', Delete: 'Padam', Export: 'Eksport', Cancel: 'Batal', Save: 'Simpan',
  Back: 'Kembali', Import: 'Import', Split: 'Pisah', Speed: 'Kelajuan', Volume: 'Kelantangan', Filters: 'Penapis',
  Effects: 'Kesan', Text: 'Teks', Audio: 'Audio', Stickers: 'Pelekat', Adjust: 'Laras', Transitions: 'Peralihan',
  Canvas: 'Kanvas', Captions: 'Sari Kata', Undo: 'Buat asal', Redo: 'Buat semula', Language: 'Bahasa',
  'Storage used': 'Storan digunakan', 'Clear all data': 'Padam semua data', 'No projects yet': 'Tiada projek lagi',
  'Easy Edits, Stunning Results!': 'Suntingan Mudah, Hasil Menakjubkan!', Templates: 'Templat', Home: 'Utama',
  'Back up project': 'Sandarkan projek', 'Restore project file': 'Pulihkan fail projek', Close: 'Tutup', Apply: 'Guna',
  'Apply to all': 'Guna pada semua', Reset: 'Set semula', Crop: 'Pangkas', Rotate: 'Putar', Layers: 'Lapisan',
  Retouch: 'Rapi', Download: 'Muat turun', Share: 'Kongsi', Resolution: 'Resolusi', Quality: 'Kualiti', Format: 'Format',
};


// Added for the full Bahasa Melayu pass (Home, navigation, dialogs, storage, privacy, settings,
// exports, toolbox, screen-reader labels, counts and error messages).
Object.assign(ms, {
  // navigation and home
  Create: 'Cipta', Exports: 'Eksport', 'Main navigation': 'Navigasi utama', 'Trending Templates': 'Templat Popular',
  'Quick Tools': 'Alat Pantas', 'Continue Editing': 'Sambung Menyunting', 'All 24 ›': 'Semua 24 ›', 'Video ›': 'Video ›', 'Photo ›': 'Foto ›',
  'Up to 4K · 60 fps': 'Hingga 4K · 60 fps', 'Full resolution': 'Resolusi penuh', '4K • FREE': '4K • PERCUMA',
  'Importing media…': 'Mengimport media…', 'Continue where you left off:': 'Sambung dari tempat terakhir:', Open: 'Buka', Dismiss: 'Tutup',
  '4K Enhancer': 'Penambah 4K', Slideshow: 'Tayangan Slaid', Compress: 'Mampat', Convert: 'Tukar', 'Remove BG': 'Buang Latar',
  'Video → Audio': 'Video → Audio', 'Video → GIF': 'Video → GIF', Collage: 'Kolaj', 'New Video': 'Video Baharu', 'From Template': 'Daripada Templat',
  'Project options': 'Pilihan projek', 'Open {name}': 'Buka {name}', 'Template {name}': 'Templat {name}', Video: 'Video', Photo: 'Foto',
  'Delete project?': 'Padam projek?', 'Project duplicated': 'Projek digandakan', 'Project restored': 'Projek dipulihkan',
  '"{name}" will be removed from Cut Sempoi. The original files on your device are not affected. This cannot be undone.':
    '"{name}" akan dibuang daripada Cut Sempoi. Fail asal pada peranti anda tidak terjejas. Tindakan ini tidak boleh dibuat asal.',
  'Tip: tap one of the + cards above to import media from your device.':
    'Petua: ketik salah satu kad + di atas untuk mengimport media daripada peranti anda.',
  // storage
  Storage: 'Storan', 'Calculating storage…': 'Mengira storan…', 'Storage size is not available in this browser.': 'Saiz storan tidak tersedia dalam pelayar ini.',
  'Nothing stored yet': 'Belum ada apa-apa disimpan', 'of {quota}': 'daripada {quota}', 'of {quota} available to this app': 'daripada {quota} tersedia untuk apl ini',
  'Everything is stored only on this device. Manage storage in Settings.': 'Semua disimpan hanya pada peranti ini. Urus storan dalam Tetapan.',
  '{n} project': '{n} projek', '{n} projects': '{n} projek', '{n} export': '{n} eksport', '{n} exports': '{n} eksport',
  'Persistent storage: on': 'Storan kekal: hidup', 'Keep my data (persistent storage)': 'Simpan data saya (storan kekal)',
  'Clear temporary cache': 'Kosongkan cache sementara', 'Temporary cache cleared': 'Cache sementara dikosongkan',
  'Storage is now persistent': 'Storan kini kekal', 'The browser did not allow persistent storage': 'Pelayar tidak membenarkan storan kekal',
  'Delete all Cut Sempoi data?': 'Padam semua data Cut Sempoi?', 'Delete everything': 'Padam semuanya', 'All data deleted': 'Semua data dipadam',
  'All projects, imported media copies, exports, presets and settings stored in Cut Sempoi will be permanently removed from this device. Your original photos and videos in your gallery are not touched.':
    'Semua projek, salinan media yang diimport, eksport, pratetap dan tetapan dalam Cut Sempoi akan dibuang secara kekal daripada peranti ini. Foto dan video asal dalam galeri anda tidak disentuh.',
  // settings / device / privacy / about
  'This device': 'Peranti ini', 'Checking…': 'Menyemak…', Privacy: 'Privasi', About: 'Perihal',
  'All editing happens on this device. Your media is never uploaded.': 'Semua suntingan berlaku pada peranti ini. Media anda tidak pernah dimuat naik.',
  'No account, no ads, no tracking, no analytics.': 'Tiada akaun, tiada iklan, tiada penjejakan, tiada analitik.',
  'Free with no watermark, subscriptions or limits.': 'Percuma tanpa tera air, langganan atau had.',
  'Open-source libraries: React, Zustand, idb, Lucide, mp4-muxer, webm-muxer (MIT/ISC licences). See LICENSES.md.':
    'Pustaka sumber terbuka: React, Zustand, idb, Lucide, mp4-muxer, webm-muxer (lesen MIT/ISC). Lihat LICENSES.md.',
  'WebGL effects': 'Kesan WebGL', 'WebCodecs (fast export)': 'WebCodecs (eksport pantas)', 'Device memory': 'Memori peranti', 'CPU threads': 'Bebenang CPU',
  '1080p H.264 export': 'Eksport 1080p H.264', '4K H.264 export': 'Eksport 4K H.264', '4K HEVC export': 'Eksport 4K HEVC', '4K VP9 export': 'Eksport 4K VP9', '4K AV1 export': 'Eksport 4K AV1',
  'Yes (max texture {n}px)': 'Ya (tekstur maks {n}px)', 'No — effects disabled': 'Tidak — kesan dimatikan', Yes: 'Ya',
  'No — real-time export fallback': 'Tidak — eksport masa nyata digunakan', Available: 'Tersedia', 'Not available': 'Tidak tersedia',
  '{n} GB (approx.)': '{n} GB (anggaran)', Unknown: 'Tidak diketahui', Supported: 'Disokong', 'Not supported on this device': 'Tidak disokong pada peranti ini',
  'Error report': 'Laporan ralat', 'No errors recorded.': 'Tiada ralat direkodkan.', '{n} error recorded on this device.': '{n} ralat direkodkan pada peranti ini.',
  '{n} errors recorded on this device.': '{n} ralat direkodkan pada peranti ini.', 'Kept only on this device; nothing is sent anywhere.': 'Disimpan hanya pada peranti ini; tiada apa-apa dihantar.',
  'Copy error report': 'Salin laporan ralat', Clear: 'Kosongkan', 'Error report copied. Paste it to your developer.': 'Laporan ralat disalin. Tampal kepada pembangun anda.',
  'Could not copy automatically. Select the text and copy it.': 'Tidak dapat menyalin secara automatik. Pilih teks dan salin.',
  'Updated {date}': 'Dikemas kini {date}', 'All rights reserved.': 'Hak cipta terpelihara.',
  // exports
  'No exports yet. Exported videos, photos and audio are kept here on this device.': 'Belum ada eksport. Video, foto dan audio yang dieksport disimpan di sini pada peranti ini.',
  'Delete export?': 'Padam eksport?', 'Save to device': 'Simpan ke peranti', 'Preview {name}': 'Pratonton {name}',
  'This removes the copy stored in Cut Sempoi. Files you already saved to your device are not affected.': 'Ini membuang salinan dalam Cut Sempoi. Fail yang telah anda simpan ke peranti tidak terjejas.',
  // toolbox and tools
  '🎬 Video tools': '🎬 Alat video', '🖼️ Photo tools': '🖼️ Alat foto', '✨ Quality enhancement': '✨ Peningkatan kualiti',
  'Everything runs on your device. Nothing is uploaded.': 'Semua berjalan pada peranti anda. Tiada apa-apa dimuat naik.',
  'Video to Audio (WAV)': 'Video ke Audio (WAV)', 'Video to GIF': 'Video ke GIF', 'Image to Video': 'Imej ke Video', 'Video Resizer': 'Pengubah Saiz Video',
  'Video Merger': 'Penggabung Video', 'Video Splitter': 'Pemisah Video', 'Audio Cutter': 'Pemotong Audio', 'Frame Extractor': 'Pengekstrak Bingkai',
  'Video Speed Changer': 'Pengubah Kelajuan Video', 'Video Blur Editor': 'Penyunting Kabur Video', 'Video Metadata Viewer': 'Pemapar Metadata Video',
  'Photo Resizer': 'Pengubah Saiz Foto', 'Photo Collage Maker': 'Pembuat Kolaj Foto', 'Background Remover': 'Pembuang Latar', 'Image to PNG': 'Imej ke PNG',
  'HEIC to JPG': 'HEIC ke JPG', 'JPG to PNG': 'JPG ke PNG', 'Photo Quality Enhancer': 'Penambah Kualiti Foto', 'Video Quality Enhancer': 'Penambah Kualiti Video',
  '4K Upscaler': 'Penaik Skala 4K',
  'Saving media to this device… keep the app open': 'Menyimpan media ke peranti ini… jangan tutup app',
  'Could not keep a copy on this device:': 'Tidak dapat menyimpan salinan pada peranti ini:',
  'Drag the box on the video to move it. Drag a corner to resize.': 'Seret kotak pada video untuk mengalihkannya. Seret bucu untuk ubah saiz.',
  'Crop ratio': 'Nisbah pangkas', Free: 'Bebas', 'Also change the video size to this ratio': 'Tukar juga saiz video kepada nisbah ini',
  'Video size': 'Saiz video', 'Apply to all clips': 'Guna pada semua klip', 'Crop applied to all clips': 'Pangkas digunakan pada semua klip',
  'New clips added to this project are cropped to {r} automatically.': 'Klip baharu dalam projek ini dipangkas kepada {r} secara automatik.', Original: 'Asal', 'Custom ratio': 'Nisbah sendiri', 'Ratio width': 'Lebar nisbah', 'Ratio height': 'Tinggi nisbah', 'Reset crop': 'Set semula pangkas',
  In: 'Masuk', Out: 'Keluar', Duration: 'Tempoh', 'In plays at the start of the clip, Out at the end.': 'Masuk dimainkan di awal klip, Keluar di hujung klip.',
  Fade: 'Pudar', 'Zoom In': 'Zum Masuk', 'Zoom Out': 'Zum Keluar', 'Slide Left': 'Gelongsor Kiri', 'Slide Right': 'Gelongsor Kanan', 'Slide Up': 'Gelongsor Atas',
  'Slide Down': 'Gelongsor Bawah', Spin: 'Putar', Pop: 'Letus', Swing: 'Hayun', Shake: 'Goncang',
  Circle: 'Bulatan', Rectangle: 'Segi empat', Heart: 'Hati', Star: 'Bintang', 'Split line': 'Garis belah', 'Horizontal position': 'Kedudukan mendatar',
  'Vertical position': 'Kedudukan menegak', Size: 'Saiz', 'Width / height': 'Lebar / tinggi', 'Invert (keep outside the shape)': 'Songsang (kekalkan luar bentuk)',
  'Clip replaced': 'Klip diganti',
  'Exit full screen': 'Keluar skrin penuh', 'Remove curve': 'Buang lengkung', Animation: 'Animasi', Mask: 'Topeng', Replace: 'Ganti',
  'Preview of {name} with sample pictures': 'Pratonton {name} dengan gambar contoh',
  'Loading preview…': 'Memuatkan pratonton…',
  'Sample pictures. Your own photos and videos replace them.': 'Gambar contoh. Foto dan video anda akan menggantikannya.',
  'Pause preview': 'Jeda pratonton',
  'Play preview': 'Main pratonton',
  'Restart preview': 'Ulang pratonton',
  'Use with my media': 'Guna dengan media saya',
  'Use with my photo': 'Guna dengan foto saya',
  'Media + music': 'Media + muzik',
  'beat sync': 'ikut rentak',
  '{n}s/photo': '{n}s/foto',
  '1. Choose your photos/videos. 2. Optionally choose music. 3. Edit text and export.': '1. Pilih foto/video anda. 2. Pilih muzik jika mahu. 3. Sunting teks dan eksport.',
  'Cuts follow the music beat.': 'Potongan mengikut rentak muzik.',
  'Choose a photo. The template\'s filter, frame and text layers are added — all editable in the photo editor.': 'Pilih foto. Penapis, bingkai dan teks templat akan ditambah — semuanya boleh disunting dalam editor foto.',
  'Beat sync': 'Ikut rentak',
  '{n}s per photo': '{n}s setiap foto',
  'Filter': 'Penapis',
  '{n} editable text(s)': '{n} teks boleh disunting',
  // errors (toasts)
  'Project not found': 'Projek tidak dijumpai', 'Export cancelled': 'Eksport dibatalkan',
  'Not enough storage space on this device to import this file.': 'Ruang storan tidak mencukupi pada peranti ini untuk mengimport fail ini.',
  'This video format is not supported by your browser or the file is corrupted.': 'Format video ini tidak disokong oleh pelayar anda atau fail rosak.',
  'This image format is not supported by your browser or the file is corrupted.': 'Format imej ini tidak disokong oleh pelayar anda atau fail rosak.',
  'This audio format is not supported or the file is corrupted.': 'Format audio ini tidak disokong atau fail rosak.',
  'This file is not a valid Cut Sempoi project.': 'Fail ini bukan projek Cut Sempoi yang sah.', 'Media file is missing from local storage.': 'Fail media tiada dalam storan tempatan.',
  'The project is empty. Add a clip first.': 'Projek kosong. Tambah klip dahulu.', 'This browser cannot export video. Please update your browser.': 'Pelayar ini tidak boleh mengeksport video. Sila kemas kini pelayar anda.',
  'WebGL is not available on this device.': 'WebGL tidak tersedia pada peranti ini.',
  '"{name}" is not a supported media file.': '"{name}" bukan fail media yang disokong.', '"{name}" is empty.': '"{name}" kosong.',
  '"{name}" has no video track that this browser can decode.': '"{name}" tiada trek video yang boleh dinyahkod oleh pelayar ini.',
  '"{name}" could not be read as audio.': '"{name}" tidak dapat dibaca sebagai audio.',
});

// Messages built at run time (with file names) are matched with these patterns.
const PATTERNS: [RegExp, string][] = [
  [/^"(.+)" is not a supported media file\.$/, '"{name}" is not a supported media file.'],
  [/^"(.+)" is empty\.$/, '"{name}" is empty.'],
  [/^"(.+)" has no video track that this browser can decode\.$/, '"{name}" has no video track that this browser can decode.'],
  [/^"(.+)" could not be read as audio\.$/, '"{name}" could not be read as audio.'],
];

type Vars = Record<string, string | number>;
const fill = (s: string, v?: Vars) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => (k in v ? String(v[k]) : `{${k}}`)) : s);

type Lang = 'en' | 'ms';
const initial: Lang = (() => { try { return localStorage.getItem('cs-lang') === 'ms' ? 'ms' : 'en'; } catch { return 'en'; } })();
document.documentElement.lang = initial;
export const useLang = create<{ lang: Lang; setLang: (l: Lang) => void }>((set) => ({
  lang: initial,
  setLang: (lang) => { try { localStorage.setItem('cs-lang', lang); } catch { /* private mode: keep for this visit */ } document.documentElement.lang = lang; set({ lang }); },
}));

/** Translate outside React (toasts, error messages). */
export function tr(k: string, v?: Vars, lang: Lang = useLang.getState().lang) {
  if (lang !== 'ms') return fill(k, v);
  if (ms[k]) return fill(ms[k], v);
  for (const [re, key] of PATTERNS) { const m = k.match(re); if (m) return fill(ms[key], { name: m[1], ...v }); }
  return fill(k, v);
}
/** "{n} project" / "{n} projects" with the right form for the count. */
export function trCount(n: number, one: string, many: string, lang?: Lang) { return tr(n === 1 ? one : many, { n }, lang); }

export function useT() {
  const lang = useLang((s) => s.lang);
  return (k: string, v?: Vars) => tr(k, v, lang);
}
