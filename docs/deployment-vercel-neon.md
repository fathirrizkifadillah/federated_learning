# Panduan Deploy Permanen Gratis 24/7 — Vercel + Neon PostgreSQL (`https://ynews.vedora.my.id`)

Panduan ini memindahkan **Y News** dari server sementara Proxmox ke infrastruktur **gratis selamanya, nyala 24/7, tanpa kartu kredit**:

- **Database:** **Neon.tech** (PostgreSQL 17 Serverless Free Tier — 500 MB, katalog 2.000 artikel + FL hanya memakai ~15 MB).
- **Backend API (`apps/api`):** **Vercel** Project #1 (`ynews-api`) — Express Serverless + Prisma (`rhel-openssl-3.0.x`).
- **Frontend Web (`apps/web`):** **Vercel** Project #2 (`ynews-web`) — Next.js 14 App Router + Same-Origin `/api/*` & `/health` rewrite ke `ynews-api`.
- **Domain & SSL:** **`https://ynews.vedora.my.id`** via Cloudflare DNS → Vercel (otomatis HTTPS agar Web Crypto API `AES-256-GCM` E2EE berjalan penuh di semua browser & HP).

---

## Langkah 1 — Buat Database PostgreSQL Gratis di Neon.tech (~2 Menit)

1. Buka **https://neon.tech** → login pakai akun GitHub kamu.
2. Klik **Create Project**:
   - **Project name:** `ynews-prod`
   - **PostgreSQL version:** `17`
   - **Region:** pilih **AWS Asia Pacific (Singapore — `ap-southeast-1`)** agar super cepat dari Indonesia.
3. Setelah jadi, klik **Connect** → copy **Connection string** (pastikan opsi **Pooled connection** aktif, bentuknya `postgresql://neondb_owner:...@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`).

---

## Langkah 2 — Isi Schema + 2.000 Artikel Asli + Model Global ke Neon (Sekali dari Laptop)

Di PowerShell laptop kamu (`c:\CODING\federated_learning\apps\api`):

```powershell
cd c:\CODING\federated_learning\apps\api
$env:DATABASE_URL="PASTE_CONNECTION_STRING_NEON_DISINI"

npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
```

Output sukses akan menampilkan:
- `Initialized Bilingual FederatedGlobalModel (MaskedFedProx-Bilingual).`
- `Created portfolio reviewer account (reviewer@ynews.demo).`
- `Indonesian (id): 1000 | English (en): 1000 | Grand Total: 2000 (0 synthetic, 100% real sources)`

---

## Langkah 3 — Deploy Backend API (`ynews-api`) di Vercel (~2 Menit)

1. Buka **https://vercel.com** → login dengan GitHub → klik **Add New → Project** → pilih repo **`federated_learning`**.
2. Atur konfigurasi:
   - **Project Name:** `ynews-api`
   - **Framework Preset:** `Other`
   - **Root Directory:** klik **Edit** → pilih **`apps/api`**
3. Buka bagian **Environment Variables** dan tambahkan:

   | Key | Value |
   | :--- | :--- |
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | *(connection string Neon dari Langkah 1)* |
   | `JWT_SECRET` | *(string acak panjang minimal 32 karakter)* |
   | `JWT_EXPIRES_IN` | `7d` |
   | `CORS_ORIGIN` | `https://ynews.vedora.my.id,http://localhost:3000` |

4. Klik **Deploy**.
5. Setelah selesai, catat URL Vercel API-nya (contoh: `https://ynews-api-xxx.vercel.app`) lalu cek di browser:
   - `https://ynews-api-xxx.vercel.app/health` → harus muncul `{"status":"HEALTHY","service":"ynews-api",...}`

---

## Langkah 4 — Deploy Frontend Web (`ynews-web`) di Vercel (~2 Menit)

1. Di Vercel Dashboard → klik **Add New → Project** lagi → import repo **`federated_learning`** yang sama.
2. Atur konfigurasi:
   - **Project Name:** `ynews-web`
   - **Framework Preset:** `Next.js` *(otomatis terdeteksi)*
   - **Root Directory:** klik **Edit** → pilih **`apps/web`**
3. Buka bagian **Environment Variables** dan tambahkan:

   | Key | Value |
   | :--- | :--- |
   | `API_BACKEND_URL` | `https://ynews-api-xxx.vercel.app` *(URL dari Langkah 3, tanpa `/` di belakang)* |
   | `NEXT_PUBLIC_API_URL` | `https://ynews.vedora.my.id/api/v1` |

4. Klik **Deploy** dan tunggu hingga hijau.

---

## Langkah 5 — Pindahkan Domain `ynews.vedora.my.id` di Cloudflare ke Vercel (~1 Menit)

1. Di Vercel project **`ynews-web`** → masuk ke **Settings → Domains** → ketik **`ynews.vedora.my.id`** → klik **Add**.
2. Vercel akan menampilkan target CNAME (biasanya `cname.vercel-dns.com` atau subdomain khusus `xxx.vercel-dns-017.com`).
3. Buka **Cloudflare Dashboard** → pilih **`vedora.my.id`** → menu **DNS → Records**:
   - Cari record `CNAME` untuk **`ynews`** (yang dulu mengarah ke `*.cfargotunnel.com`).
   - Klik **Edit**:
     - **Target:** isi CNAME dari Vercel tadi (misal `cname.vercel-dns.com`)
     - **Proxy status:** ubah ke **DNS only (awan abu-abu)** dulu agar sertifikat SSL Vercel langsung terbit tanpa error redirect loop!
   - Klik **Save**.
4. Balik ke Vercel → **Settings → Domains** → klik **Refresh** (biasanya dalam 30–60 detik berubah menjadi **Valid Configuration** hijau!).

---

## Langkah 6 — Verifikasi Live Portfolio!

Buka di browser & HP:
1. **`https://ynews.vedora.my.id/health`** → `{"status":"HEALTHY","service":"ynews-api","version":"2.0.0"}`
2. **`https://ynews.vedora.my.id`** → 2.000 artikel asli (ID/EN), logo **Y News Editorial**
3. Login dengan akun kamu (atau akun reviewer `reviewer@ynews.demo` / `Reviewer123!`), baca 3 artikel, cek **`/edge-data`** dan **`/fl-network`**!

Mulai saat ini, **setiap `git push` ke `main` otomatis ter-deploy 24/7 oleh Vercel** tanpa perlu menyalakan server lokal/Proxmox lagi!
