# PRD — Smart Air Purifier Web Dashboard

Dokumen ini menjelaskan struktur, tujuan, dan kebutuhan produk dari **Smart Air Purifier Web**, sebuah sistem monitoring & kendali kualitas udara berbasis IoT (ESP32 + MQTT) dengan dashboard web dan klasifikasi kualitas udara menggunakan Machine Learning (K-Means).

- **Versi:** 1.0
- **Status:** Implementasi berjalan (working draft)
- **Kelompok:** Kelompok 1
- **Unit perangkat:** `ap01` (DEVICE_ID ESP32: `kelompok1-ap01`)

---

## 1. Ringkasan Produk

Smart Air Purifier Web adalah aplikasi dashboard yang memungkinkan pengguna memantau kondisi udara secara real-time (debu, suhu, kelembapan, gas CO, dan indeks gas/VOC) sekaligus mengendalikan perangkat purifier (mode AUTO/MANUAL, kipas exhaust, dan lampu UV-C).

Sistem terdiri dari tiga bagian utama:

1. **Firmware ESP32** — membaca sensor dan mengeksekusi aktuator.
2. **Backend (Node.js/Express)** — jembatan MQTT ↔ REST API, autentikasi JWT, klasifikasi ML, penyimpanan time-series ke InfluxDB.
3. **Web Dashboard (Next.js/React)** — antarmuka pengguna untuk monitoring dan kontrol.

---

## 2. Latar Belakang & Masalah

- Kualitas udara dalam ruangan (debu, asap, gas) sulit dipantau secara manual.
- Perangkat purifier konvensional tidak memberikan data kuantitatif dan tidak dapat dikendalikan dari jarak jauh.
- Diperlukan sistem yang mampu:
  - Menampilkan kondisi udara secara real-time.
  - Mengklasifikasikan kondisi udara dan mengambil tindakan otomatis.
  - Memberi kontrol manual dengan pengaman keselamatan (interlock UV-C).

---

## 3. Tujuan & Metrik Keberhasilan

| Tujuan | Metrik |
| --- | --- |
| Monitoring real-time | Dashboard memperbarui status tiap ±5 detik |
| Kontrol perangkat | Perintah web sampai ke ESP32 via MQTT < 2 detik |
| Klasifikasi kondisi udara | Prediksi K-Means tampil beserta label kondisi & kluster |
| Keselamatan | UV-C tidak pernah menyala saat penutup terbuka / perangkat offline |
| Riwayat | Grafik tren & log kejadian tersedia bagi pengguna terautentikasi |
| Keamanan akses | RBAC 3 peran (admin/operator/viewer) + JWT |

---

## 4. Pengguna & Peran (RBAC)

| Peran | Hak Akses |
| --- | --- |
| **viewer** | Melihat dashboard, sensor real-time, grafik & log. **Tidak** dapat mengirim perintah. |
| **operator** | Semua akses viewer + mengubah mode, kipas, UV-C, ambang debu. |
| **admin** | Sama seperti operator (hak penuh). |

Aturan penting:
- Endpoint `POST /api/perintah` hanya untuk `operator` / `admin` (selain itu `403`).
- Token disimpan di `localStorage` (`purifier_token`, `purifier_role`, `purifier_user`).
- Token JWT berlaku **8 jam**.
- Tanpa token valid → diarahkan ke `/login`.

---

## 5. Ruang Lingkup

### In Scope
- Dashboard monitoring real-time.
- Kontrol perangkat (mode, kipas, UV-C, ambang debu).
- Autentikasi & otorisasi berbasis peran.
- Riwayat telemetri (grafik) dan log kejadian.
- Klasifikasi kualitas udara (K-Means) di backend.

### Out of Scope (saat ini)
- Manajemen pengguna via UI (akun dibuat via `seed.js`).
- Multi-device / multi-tenant (saat ini hardcoded unit `ap01`).
- Notifikasi push / email.
- Aplikasi mobile native.

---

## 6. Arsitektur Sistem

```
┌─────────────┐   MQTT    ┌──────────────────┐   REST/JSON   ┌──────────────────┐
│  ESP32      │ ────────▶ │  Broker MQTT     │ ────────────▶ │  Web Dashboard   │
│ (sensor &   │ ◀──────── │ (Mosquitto/EMQX) │ ◀──────────── │  (Next.js/React) │
│  aktuator)  │  cmd/...  └────────┬─────────┘   JWT Bearer  └──────────────────┘
└─────────────┘                   │
                                  │ sub/pub
                          ┌───────▼────────┐   write/query   ┌──────────────┐
                          │ Backend Express│ ──────────────▶ │  InfluxDB    │
                          │ + ML Classifier│                 │ (time-series)│
                          └────────────────┘                 └──────────────┘
```

Alur data:
1. ESP32 mempublikasikan telemetri & status ke broker MQTT tiap 5 detik.
2. Backend subscribe `TOPIC_ROOT/#`, memproses pesan, menjalankan ML, menyimpan ke InfluxDB.
3. Di mode AUTO, backend mengirim perintah `cmd/kipas` & `cmd/uv` berdasarkan hasil ML.
4. Web melakukan polling `GET /api/status` tiap 5 detik dan menampilkan data.

---

## 7. Tech Stack

### Web (`air-purifier-web`)
- **Framework:** Next.js `16.4.6` (App Router, Turbopack)
- **UI:** React `19.3.0`, Tailwind CSS `4.3.3`
- **Ikon:** `lucide-react`
- **Chart:** `chart.js` + `react-chartjs-2`
- **Bahasa:** TypeScript `strict`
- **Alias import:** `@/*` → `src/*`

### Backend (`air-purifier-backend`)
- **Runtime:** Node.js, Express `5.3.0` (CommonJS)
- **Auth:** `jsonwebtoken`, `bcryptjs`
- **IoT:** `mqtt`, `aedes` (broker opsional)
- **Time-series:** `@influxdata/influxdb-client`
- **Konfigurasi:** `dotenv`

### Firmware (`air-purifier-firmware`)
- ESP32 (Arduino), library: `WiFi`, `PubSubClient`, `ArduinoJson`, `DHT`.

---

## 8. Struktur Proyek (Detail)

Struktur di bawah mencakup **seluruh folder** proyek mulai dari root `project-air-purifier`. Folder hasil build/dependency (`node_modules/`, `.next/`, `.git/`) tidak ditampilkan penuh karena bersifat generated/eksternal.

### 8.1 Struktur Root `project-air-purifier/`

```
project-air-purifier/
├─ .dockerignore                 # Daftar file yang dikecualikan saat docker build
├─ .gitignore                    # File/folder yang diabaikan Git
├─ Dockerfile                    # Image produksi web (node:20-alpine)
├─ docker-compose.yml            # Orkestrasi container web (port 80:3000)
├─ package-lock.json             # Lockfile root (konteks build Docker)
├─ PRD.md                        # Dokumen ini
│
├─ air-purifier-web/             # Aplikasi web (Next.js + React)
├─ air-purifier-backend/         # Server API & jembatan MQTT/InfluxDB
└─ air-purifier-firmware/        # Kode perangkat ESP32
```

Peran tiap sub-proyek:

| Folder | Peran | Entry Point |
| --- | --- | --- |
| `air-purifier-web/` | Dashboard web (UI, polling REST, kontrol) | `src/app/page.tsx`, `src/app/login/page.tsx` |
| `air-purifier-backend/` | REST API + MQTT bridge + ML + InfluxDB | `index.js` |
| `air-purifier-firmware/` | Firmware sensor & aktuator ESP32 | `esp32_air_purifier/esp32_air_purifier.ino` |

### 8.2 Struktur Detail `air-purifier-web/`

```
air-purifier-web/
├─ .env.local                    # NEXT_PUBLIC_API_URL (mis. http://localhost:4000/api)
├─ .gitignore                    # Ignore khusus web (.next, node_modules, dll.)
├─ AGENTS.md                     # Aturan agen/Next.js (auto-generated next dev)
├─ eslint.config.mjs             # Konfigurasi ESLint (eslint-config-next)
├─ next.config.ts                # Next.js config: cacheComponents, Turbopack + Tailwind loader
├─ next-env.d.ts                 # Tipe global Next.js (auto-generated)
├─ package.json                  # Dependensi & script (dev/build/start/lint)
├─ package-lock.json             # Lockfile dependensi web
├─ README.md                     # README bawaan create-next-app
├─ tsconfig.json                 # TypeScript strict + alias @/* → src/*
├─ tsconfig.tsbuildinfo          # Cache incremental TypeScript (generated)
│
├─ public/                       # Aset statis yang disajikan apa adanya
│  ├─ file.svg                   # Ikon default template
│  ├─ globe.svg                  # Ikon default template
│  ├─ next.svg                   # Logo Next.js default
│  ├─ vercel.svg                 # Logo Vercel default
│  └─ window.svg                 # Ikon default template
│
└─ src/                          # Kode sumber aplikasi
   ├─ app/                       # App Router Next.js
   │  ├─ favicon.ico             # Favicon situs
   │  ├─ globals.css             # Tailwind + tema warna (@theme CSS variables)
   │  ├─ layout.tsx              # Root layout: font Geist, metadata, <body>
   │  ├─ page.tsx                # Halaman dashboard utama ("/")
   │  └─ login/
   │     └─ page.tsx             # Halaman login ("/login")
   │
   ├─ components/                # Komponen UI yang dapat dipakai ulang
   │  ├─ ControlPanel.tsx        # Panel kontrol mode/kipas/UV + RBAC + interlock
   │  ├─ HistoryChart.tsx        # Grafik tren telemetri (Chart.js)
   │  ├─ Navbar.tsx              # Header: brand, status online, user, logout
   │  └─ SensorCards.tsx         # Kartu sensor real-time + klasifikasi ML + status UV
   │
   ├─ services/                  # Lapisan akses data / API
   │  └─ api.ts                  # fetch REST (loginUser, fetchStatus, sendCommand,
   │                             #   fetchHistoryData) + mode mock
   │
   └─ types/                     # Definisi tipe TypeScript bersama
      └─ purifier.ts             # StatusResponse, CommandPayload, TelemetryHistoryPoint,
                                 #   EventLogItem, Role, PurifierMode, dll.
```

### 8.3 Struktur Detail `air-purifier-backend/`

```
air-purifier-backend/
├─ .env                          # Konfigurasi runtime (PORT, JWT, MQTT, InfluxDB, kalibrasi)
├─ index.js                      # Entry point: Express REST API, MQTT bridge, ML trigger,
│                                #   InfluxDB write/query, health check, graceful shutdown
├─ mlClassifier.js               # Klasifikasi kualitas udara (K-Means + High Humidity Guard)
├─ package.json                  # Dependensi & script (start/dev/seed)
├─ package-lock.json             # Lockfile dependensi backend
├─ seed.js                       # Membuat/memperbarui akun awal dari SEED_ADMIN_* di .env
├─ simulator-esp32.js            # Simulator perangkat ESP32 via MQTT (tanpa hardware)
├─ userStore.js                  # Baca/tulis user persisten (users.json) + hashing bcrypt
└─ users.json                    # Basis data user (username, passwordHash, role)
```

### 8.4 Struktur Detail `air-purifier-firmware/`

```
air-purifier-firmware/
└─ esp32_air_purifier/
   └─ esp32_air_purifier.ino     # Firmware ESP32: WiFi + MQTT, baca sensor
                                 #   (DHT22, MQ-7, MQ-135, GP2Y1010AU0F, reed switch),
                                 #   kontrol relay kipas & UV, interlock, fallback ambang
```

### 8.5 Peta File Generated / Diabaikan

Folder berikut dihasilkan otomatis dan tidak di-commit (lihat `.gitignore`):

| Folder | Keterangan |
| --- | --- |
| `air-purifier-web/node_modules/` | Dependensi npm web |
| `air-purifier-web/.next/` | Hasil build & cache Next.js |
| `air-purifier-backend/node_modules/` | Dependensi npm backend |
| `.git/` | Metadata repositori Git |

### 8.6 Rute / Halaman

| Rute | File | Deskripsi | Akses |
| --- | --- | --- | --- |
| `/login` | `src/app/login/page.tsx` | Form login (username, password, show/hide). Menyimpan token & role ke `localStorage`. | Publik |
| `/` | `src/app/page.tsx` | Dashboard utama: sensor, kontrol, riwayat. Redirect ke `/login` jika tidak ada token. | Terautentikasi |

### 8.7 Komposisi Halaman Dashboard (`/`)

Urutan blok UI dari atas ke bawah:

1. **Navbar** (`Navbar.tsx`)
   - Brand "Smart Air Purifier", unit `ap01`.
   - Indikator status perangkat `online`/`offline`.
   - Info `username` + `role`, tombol logout.

2. **Toast notifikasi** (inline di `page.tsx`)
   - Umpan balik sukses (`202`) / gagal perintah.

3. **SensorCards** (`SensorCards.tsx`)
   - Banner error hardware bila `status.error !== 'OK'`.
   - Kartu **Klasifikasi Kualitas Udara (K-Means)** — badge kelas + kondisi + kluster + waktu update.
   - Kartu **Keamanan Ruang UV-C (Reed Switch)** — penutup tertutup/terbuka.
   - Grid 4 kartu sensor: **Kadar Debu (GP2Y1010AU0F)**, **Suhu & Kelembapan (DHT22)**, **CO (MQ-7)**, **Indeks Gas (MQ-135)**.
   - Nilai ppm tampil bila kalibrasi R0 tersedia; jika tidak, tampil nilai ADC mentah.

4. **ControlPanel** (`ControlPanel.tsx`)
   - Kartu **Mode Sistem** (AUTO / MANUAL).
   - Kartu **Kipas Exhaust** (aktif manual).
   - Kartu **Lampu UV-C** (dengan pengaman interlock).
   - Tombol dinonaktifkan sesuai peran, mode, status online, dan status penutup.

5. **Bagian Riwayat** (inline di `page.tsx`)
   - Header + tombol "Muat Ulang Riwayat".
   - **Grafik Tren Telemetri** (`HistoryChart.tsx`) — debu, suhu, kelembapan.
   - **Tabel Log Kejadian & Perintah** — 10 kejadian terbaru (waktu, jenis, detail, pengguna).

### 8.8 Komponen & Tanggung Jawab

| Komponen | Input/Props | Tanggung Jawab |
| --- | --- | --- |
| `Navbar` | `online`, `role`, `username` | Menampilkan identitas & status, logout. |
| `SensorCards` | `data: StatusResponse` | Menampilkan telemetri, klasifikasi ML, status UV, error hardware. |
| `ControlPanel` | `data`, `role`, `onSendCommand` | Mengirim perintah dengan validasi hak akses & interlock. |
| `HistoryChart` | `points: TelemetryHistoryPoint[]` | Render grafik garis multi-series. |
| `api.ts` | — | Abstraksi `fetch` REST (`loginUser`, `fetchStatus`, `sendCommand`, `fetchHistoryData`) + mode mock. |
| `purifier.ts` | — | Definisi tipe `StatusResponse`, `CommandPayload`, `TelemetryHistoryPoint`, `EventLogItem`, `Role`, dll. |

### 8.9 State Management (di `page.tsx`)

- `token`, `role`, `username` — sesi dari `localStorage`.
- `data` — status real-time (`StatusResponse`).
- `telemetriHistory`, `kejadianLog` — data riwayat.
- `loadingHistory` — indikator loading grafik.
- `toast` — notifikasi hasil perintah.
- **Polling:** `setInterval(fetchStatus, 5000)`; error `401` → hapus token & redirect `/login`.

### 8.10 Tema Warna (`globals.css`)

| Variabel | Nilai | Penggunaan |
| --- | --- | --- |
| `--color-main-color` | `#0b1f3a` | Deep navy, teks utama & navbar |
| `--color-main-color-elevated` | `#16325b` | Aksen gelap |
| `--color-main-color-light` | `#e8f1fb` | Latar kartu/soft |
| `--color-main-color-soft` | `#93c5fd` | Teks sekunder di navbar |
| `--color-accent-blue` | `#2575fc` | Tombol aksi utama |
| `--color-danger-color` | `#c92a2a` | Error/danger |
| Body background | `#f4f7fb` | Latar halaman |

---

## 9. Fitur & User Flow

### 9.1 Login
1. Pengguna membuka `/login` (atau diarahkan karena belum punya token).
2. Mengisi username & password → `loginUser()`.
3. Sukses: simpan `token`, `role`, `username` → redirect `/`.
4. Gagal: tampilkan pesan error.

### 9.2 Monitoring
1. Dashboard memuat token dari `localStorage`.
2. Ambil status (`GET /api/status`) & riwayat (`/riwayat/telemetri`, `/riwayat/kejadian`).
3. Polling status tiap 5 detik.
4. Tampilkan kartu sensor, klasifikasi ML, status UV, grafik, dan log.

### 9.3 Kontrol Perangkat
1. Operator/admin memilih target & nilai (`mode`, `kipas`, `uv`, `ambang_debu`).
2. `POST /api/perintah` dengan JWT.
3. Backend memvalidasi nilai → publish MQTT `cmd/{target}` → respons `202`.
4. ESP32 mengeksekusi, publish `status`, dashboard me-refresh status & riwayat.

### 9.4 Mode Otomatis (AUTO)
1. Telemetri masuk → backend jalankan K-Means.
2. Hasil `recommendedAction` (fan/uv) dibandingkan status saat ini.
3. Backend publish `cmd/kipas` & `cmd/uv`.
4. UV hanya ON jika status **Bahaya** dan penutup tertutup.
5. Jika backend senyap > 30 detik, ESP32 kembali ke ambang debu lokal (fallback).

---

## 10. Kontrak Data & API

### 10.1 `StatusResponse`
```ts
{
  online: boolean,
  telemetri: {
    debu_ugm3: number, mq7_adc: number, mq135_adc: number,
    suhu_c: number, rh_persen: number,
    co_ppm_est: number|null, gas_ppm_est: number|null,
    mq7_ppm: number|null, mq135_ppm: number|null
  },
  status: { mode: 'AUTO'|'MANUAL', kipas: boolean, uv: boolean,
            penutup_tertutup: boolean, error: DeviceError },
  prediksi: { kelas: AirQualityClass, kondisi?: string,
              kluster?: number, statusCode?: number },
  diperbarui: string
}
```

### 10.2 Endpoint REST

| Method | Path | Auth | Deskripsi |
| --- | --- | --- | --- |
| `POST` | `/api/auth/login` | – | Login, balikan `{ token, role }` |
| `GET` | `/api/status` | JWT | Status terakhir (dari RAM) |
| `POST` | `/api/perintah` | JWT (operator/admin) | Kirim perintah ke MQTT (`202`) |
| `GET` | `/api/riwayat/telemetri` | JWT | Riwayat 1 jam, agregasi 5 menit (InfluxDB) |
| `GET` | `/api/riwayat/kejadian` | JWT | Log kejadian (maks 50 di memori) |
| `GET` | `/health` | – | Health check MQTT + InfluxDB |

### 10.3 Validasi Perintah (`POST /api/perintah`)
```ts
{ target: 'mode'|'kipas'|'uv'|'ambang_debu', nilai: string|number }
```
- `mode`: `AUTO` | `MANUAL`
- `kipas`, `uv`: `ON` | `OFF`
- `ambang_debu`: angka `5`–`500`
- UV ON ditolak (`409`) jika perangkat offline.

---

## 11. Topik & Payload MQTT

`TOPIC_ROOT` = `purifier/kelompok1-ap01` (firmware) dan dikonfigurasi via env backend.

| Topik | Arah | Payload |
| --- | --- | --- |
| `{root}/telemetry` | ESP32 → Broker | `{ adc_debu, debu_ugm3, mq7_adc, mq135_adc, suhu_c, rh_persen }` |
| `{root}/status` | ESP32 → Broker | `{ mode, kipas, uv, penutup_tertutup, error }` |
| `{root}/availability` | ESP32 → Broker | `online` / `offline` (retained, LWT) |
| `{root}/prediksi` | Backend → Broker | `{ kelas, ... }` (opsional) |
| `{root}/cmd/mode` | Web → ESP32 | `AUTO` / `MANUAL` |
| `{root}/cmd/kipas` | Web/Backend → ESP32 | `ON` / `OFF` |
| `{root}/cmd/uv` | Web/Backend → ESP32 | `ON` / `OFF` |
| `{root}/cmd/ambang_debu` | Web → ESP32 | angka (5–500) |

Catatan: perintah sakelar **tidak** di-retain agar tidak di-replay saat reconnect.

---

## 12. Integrasi Machine Learning (K-Means)

- File: `air-purifier-backend/mlClassifier.js`.
- Fitur: `[adc_debu, adc_mq135, adc_mq7, temp, hum]` (urutan wajib sama saat training).
- Praproses: standardisasi Z-score (mean & scale tetap).
- 4 centroid → pemetaan kondisi:

| Kluster | Kondisi | Status | Aksi Fan | Aksi UV |
| --- | --- | --- | --- | --- |
| 0 | Bau Kimia / Parfum | Waspada | ON | OFF |
| 1 | Lembap / Uap Air | Aman | OFF | OFF |
| 2 | Udara Bersih | Aman | OFF | OFF |
| 3 | Asap Rokok | Bahaya | ON | ON |

- **High Humidity Guard:** jika `hum > 80` dan `adc_mq135 ≤ 723` → paksa "Lembap / Uap Air" (Aman).
- Hasil disimpan di `prediksi` (`kelas`, `kondisi`, `kluster`, `statusCode`) dan ditulis ke InfluxDB.

---

## 13. Aturan Bisnis & Keamanan

1. **RBAC:** hanya operator/admin yang boleh mengirim perintah.
2. **Interlock UV-C (berlapis):**
   - Web: tombol UV nonaktif jika penutup terbuka / offline / mode AUTO.
   - Backend: tolak UV ON jika offline (`409`).
   - Backend AUTO: UV ON hanya jika status Bahaya **dan** penutup tertutup.
   - Firmware: `uvNyala` dipaksa `false` bila penutup terbuka atau MQTT terputus.
3. **Fallback AUTO:** bila backend tidak mengirim perintah > 30 detik, ESP32 memakai ambang debu lokal.
4. **Validasi input:** seluruh nilai perintah divalidasi sebelum publish.
5. **Secret:** `JWT_SECRET` wajib ≥ 16 karakter; kredensial via `.env`.

---

## 14. Non-Functional Requirements

- **Responsif:** grid adaptif (mobile → desktop) dengan Tailwind.
- **Latensi:** polling 5 detik; perintah MQTT QoS 1.
- **Ketahanan:** reconnect MQTT otomatis; ESP32 non-blocking.
- **Observability:** `GET /health` melaporkan status MQTT & InfluxDB; log konsol backend.
- **Keamanan:** CORS berbasis whitelist (`CORS_ORIGIN`); JWT 8 jam.
- **Graceful shutdown:** flush InfluxDB & tutup MQTT saat SIGINT/SIGTERM.

---

## 15. Konfigurasi Environment

### Web (`.env.local`)
```
NEXT_PUBLIC_API_URL=http://localhost:4000/api
```

### Backend (`.env`)
```
PORT=4000
CORS_ORIGIN=http://localhost:3000
JWT_SECRET=<min 16 karakter>
USERS_FILE=./users.json

# MQTT
MQTT_URL=mqtt://127.0.0.1:1883
MQTT_USER=
MQTT_PASS=
MQTT_TOPIC_ROOT=purifier/kelompok1-ap01

# InfluxDB
INFLUX_URL=
INFLUX_ORG=
INFLUX_BUCKET=
INFLUX_TOKEN=

# Kalibrasi MQ
MQ_ADC_MAX=4095
MQ_ADC_VREF=3.3
MQ_VSUPPLY=5
MQ_DIVIDER_FACTOR=1.667
MQ7_R0=...
MQ135_R0=...
MQ7_RL_KOHM=10
MQ135_RL_KOHM=10

# Seed admin
SEED_ADMIN_USERNAME=...
SEED_ADMIN_PASSWORD=...   # min 8 karakter
SEED_ADMIN_ROLE=admin
```

### Firmware (di `.ino`)
- `WIFI_SSID`, `WIFI_PASS`
- `MQTT_HOST` (`broker.emqx.io`), `MQTT_PORT` (1883)
- `DEVICE_ID` → `kelompok1-ap01`

---

## 16. Menjalankan & Deployment

### Pengembangan
```bash
# Backend
cd air-purifier-backend
npm install
npm run seed     # buat akun admin pertama
npm start        # http://localhost:4000

# Web
cd air-purifier-web
npm install
npm run dev      # http://localhost:3000
```

### Simulasi perangkat (tanpa hardware)
```bash
cd air-purifier-backend
npm run ...      # jalankan simulator-esp32.js (node simulator-esp32.js)
```

### Deployment
- `docker-compose.yml` memetakan port `80:3000` untuk **web** (`NODE_ENV=production`).
- Root `Dockerfile` berbasis `node:20-alpine` (`npm install --production` → `npm start`).
- Backend & broker MQTT/InfluxDB dijalankan terpisah (mis. self-hosted atau cloud).

---

## 17. Akun Demo (hasil seed)

| Username | Role |
| --- | --- |
| `admin@gmail.com` | admin |
| `admin` | operator |
| `dosen` | viewer |

> Password dikelola via `seed.js` / `.env`; hash disimpan di `users.json`.

---

## 18. Roadmap / Pengembangan Lanjutan

- Halaman manajemen pengguna & perangkat (multi-unit).
- Notifikasi real-time (WebSocket) menggantikan polling.
- Push/email alert saat status Bahaya.
- Konfigurasi ambang & kalibrasi via UI.
- Audit log persisten penuh di InfluxDB.
- Unit & integration test (API + komponen).

---

## 19. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Broker MQTT publik tidak stabil | Data terputus | Reconnect otomatis + fallback lokal ESP32 |
| InfluxDB tidak tersedia | Riwayat kosong | Log memori (`recentEvents`) sebagai cadangan |
| Token di `localStorage` (XSS) | Pencurian sesi | CSP, sanitasi, pertimbangkan httpOnly cookie |
| Kalibrasi sensor belum akurat | Nilai ppm meleset | Tampilkan ADC mentah + konfigurasi R0 via env |
| UV-C tidak aman | Bahaya kesehatan | Interlock berlapis (web, backend, firmware) |

---

## 20. Lampiran — Peta File Kunci

| File | Peran |
| --- | --- |
| `air-purifier-web/src/app/page.tsx` | Dashboard utama & orkestrasi state/polling |
| `air-purifier-web/src/app/login/page.tsx` | Halaman login |
| `air-purifier-web/src/components/Navbar.tsx` | Header & logout |
| `air-purifier-web/src/components/SensorCards.tsx` | Kartu sensor & prediksi ML |
| `air-purifier-web/src/components/ControlPanel.tsx` | Kontrol perangkat + RBAC + interlock |
| `air-purifier-web/src/components/HistoryChart.tsx` | Grafik tren Chart.js |
| `air-purifier-web/src/services/api.ts` | Layer API & mode mock |
| `air-purifier-web/src/types/purifier.ts` | Tipe/kontrak data |
| `air-purifier-backend/index.js` | REST API, MQTT bridge, InfluxDB, ML trigger |
| `air-purifier-backend/mlClassifier.js` | Klasifikasi K-Means |
| `air-purifier-backend/userStore.js` | Penyimpanan user (JSON) |
| `air-purifier-backend/simulator-esp32.js` | Simulator perangkat |
| `air-purifier-firmware/esp32_air_purifier/esp32_air_purifier.ino` | Firmware ESP32 |
