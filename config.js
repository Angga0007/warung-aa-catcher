/**
 * Konfigurasi Supabase untuk Papan Skor Online (Leaderboard) "Warung AA Catcher".
 *
 * Cara mendapatkan nilai ini:
 * 1. Buka dashboard Supabase project Anda (https://supabase.com/dashboard).
 * 2. Masuk ke menu Project Settings (ikon roda gigi) -> API.
 * 3. Salin "Project URL" ke SUPABASE_URL.
 * 4. Salin kunci "anon" / "public" ke SUPABASE_ANON_KEY.
 *
 * PERINGATAN KEAMANAN:
 * JANGAN PERNAH memasukkan "service_role" key di file ini atau di kode front-end!
 * Kunci "anon" aman dipakai di browser selama Row Level Security (RLS) aktif.
 */
window.WARUNG_CONFIG = {
  SUPABASE_URL: "https://YOUR_PROJECT_ID.supabase.co",
  SUPABASE_ANON_KEY: "YOUR_SUPABASE_ANON_KEY"
};
