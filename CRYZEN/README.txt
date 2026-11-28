CRYZEN WEB — PAKET SUMBER

PENTING:
- Ini paket sumber website, bukan website yang sudah online.
- SQL utama yang sudah kamu jalankan tidak perlu dijalankan ulang.
- Fitur panggilan membutuhkan tabel call_signals dan call_sessions dari calls_migration.sql yang sebelumnya kamu jalankan.
- Kode panggilan WebRTC ini masih versi dasar dan belum diuji di semua jaringan/perangkat. Panggilan mungkin memerlukan TURN server agar stabil.
- Struktur tabel Supabase harus cocok dengan query di aplikasi. Jika nama kolom di database berbeda, perlu penyesuaian.

CARA MENJALANKAN DI KOMPUTER:
1. Ekstrak ZIP ini.
2. Pasang Node.js versi LTS dari https://nodejs.org
3. Buka folder CRYZEN di VS Code.
4. Salin .env.example menjadi .env
5. Isi VITE_SUPABASE_URL dengan URL proyek Supabase kamu.
6. Isi VITE_SUPABASE_ANON_KEY dengan publishable key Supabase kamu.
7. Buka Terminal di folder proyek, jalankan:
   npm install
   npm run dev
8. Buka alamat lokal yang ditampilkan terminal.

CATATAN KEAMANAN:
Publishable key memang untuk frontend. Jangan pernah memasukkan service_role key ke file .env frontend.
Admin approval dan kebijakan RLS harus tetap diatur aman dari Supabase.
