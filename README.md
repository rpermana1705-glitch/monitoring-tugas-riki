# Monitoring Tugas Kuliah

Dashboard statis yang mendukung sinkronisasi lintas perangkat melalui Supabase.

## Aktivasi Supabase

1. Buat project Supabase.
2. Jalankan `supabase.sql` pada SQL Editor Supabase.
3. Aktifkan Realtime untuk tabel `dashboard_state` bila belum aktif otomatis.
4. Buka `Project Settings` > `API`.
5. Isi `supabase-config.js` dengan Project URL dan anon/public key.
6. Jangan menaruh `service_role` atau secret key dalam file ini.

## Deploy

Upload seluruh folder ke Netlify atau Vercel sebagai situs statis. Nama situs dapat diatur menjadi `monitoring-tugas-riki`.
