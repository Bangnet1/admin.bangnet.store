# Bangnet Store Admin

Dashboard administrasi untuk toko digital Bangnet Store. Frontend React + TypeScript + Vite + Tailwind, memakai project Supabase yang sama dengan storefront.

## Fitur
- Login Supabase Auth khusus akun admin yang diizinkan.
- Ringkasan produk aktif, stok menipis/habis, dan omzet transaksi berstatus paid.
- CRUD produk: nama, kategori, deskripsi, harga jual, modal, stok, URL gambar, masa aktif, arsip/aktifkan kembali.
- Daftar pesanan, pencarian/filter status, dan pembaruan status.
- Ekspor daftar produk ke CSV.
- Desain responsif desktop dan mobile.

## Setup lokal
1. Salin `.env.example` menjadi `.env.local`.
2. Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` dari Supabase Project Settings → API.
3. Pastikan akun administrator dibuat di Supabase Auth dan emailnya `bangunwicaksono553@gmail.com`.
4. Jalankan `npm install`, lalu `npm run dev`.

## Deploy Vercel
- Import repository `Bangnet1/admin.bangnet.store`.
- Framework: Vite; build command `npm run build`; output directory `dist`.
- Tambahkan environment variables `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
- Deploy ke domain admin yang diinginkan, misalnya `admin.bangnet.store`.

## Keamanan
Jangan pernah menaruh Supabase service-role key di frontend. Dashboard menggunakan anon/publishable key dan Supabase RLS. Kebijakan tabel `products` dan `store_orders` pada project bersama membatasi akses tulis/baca admin ke email administrator yang terdaftar.
