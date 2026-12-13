<div align="center">

# 🤖 Moonveil

**Bot WhatsApp multi-device buat kelola grup — welcome otomatis, game seru, poin dan statistik pesan member, admin tools lengkap.**

[![Node](https://img.shields.io/badge/node-%3E%3D20-3fb950?logo=node.js&logoColor=white)](https://nodejs.org)
[![Baileys](https://img.shields.io/badge/Baileys-6.7.24-58a6ff)](https://github.com/WhiskeySockets/Baileys)
[![Tests](https://img.shields.io/badge/tests-node%20--test-3fb950)](tests)
[![Commands](https://img.shields.io/badge/commands-143-8957e5)](#-referensi-command)
[![PM2](https://img.shields.io/badge/PM2-ready-f38020?logo=pm2&logoColor=white)](#-jalanin-di-produksi-dengan-pm2)
[![License](https://img.shields.io/badge/license-MIT-8b949e)](#-kredit--lisensi)

*[Deskripsi](#-deskripsi-proyek) • [Fitur](#-fitur-unggulan) • [Arsitektur](#%EF%B8%8F-arsitektur-proyek) • [Install](#-cara-install) • [PM2](#-jalanin-di-produksi-dengan-pm2) • [Kontributor](#-kontributor)*

<img src="docs/ss/ss-pm2.png" alt="Moonveil jalan di PM2" width="720"/>

</div>

---

## 📖 Deskripsi Proyek

**Moonveil** itu bot WhatsApp buat ngelola grup, dibangun di atas [Baileys](https://github.com/WhiskeySockets/Baileys) 6.7.24 — library WebSocket yang ngikutin protokol WhatsApp Web. Jadi botnya jalan pakai **nomor WA biasa**: tautkan sekali pakai pairing code (default) atau QR. Gak perlu Business API, gak perlu bayar Meta, gak perlu ribet verifikasi bisnis.

Bot ini dirancang buat skenario **grup komunitas / grup hangout** yang biasanya cuma butuh tiga hal:

1. **Welcome & goodbye otomatis** — ada yang join atau keluar, bot nyapa pakai template yang bisa diatur sendiri per grup. Placeholder `@user` dan `@group` otomatis keganti (dan `@group` sekarang nampilin **nama grup asli**, bukan angka JID mentah).
2. **Game buat ramein grup** — quiz, tebak angka, tebak kata, math challenge, suit, tictactoe dua pemain, **sambung kata** (semua grup, jawab langsung di chat), dan **werewolf** (peran dikirim via DM: werewolf, peramal, dokter, warga). Semua game nyambung ke sistem poin.
3. **Baca aktivitas member** — `.count` menghitung pesan member per grup, tanpa dicampur poin game. `.points` tetap jadi skor gabungan buat seru-seruan. Jadi kelihatan siapa yang paling rajin ngobrol dan siapa yang cuma nonton.

Selain itu ada fitur admin (kick, promosi, warn, mute grup), auto-reply trigger yang bisa pakai media/sticker, downloader (TikTok, YouTube, Instagram), tools crypto (harga coin real-time dari CoinGecko), polling/voting, jadwal pesan harian, pengingat ulang tahun, dan broadcast ke semua grup.

> **Filosofinya simpel:** satu nomor WA, VPS murah (1 GB RAM udah lebih), dijaga PM2 biar hidup 24/7, data disimpan di file JSON yang gampang di-backup — tinggal `cp`, selesai.

<div align="center">
<img src="docs/ss/ss-menu.png" alt="Menu bot" width="620"/>
<p><i>Arsip menu sebelum <code>.count</code>, <code>.skata</code>, dan <code>.ww</code> masuk; jalankan <code>.menu</code> buat daftar terbaru (64 command).</i></p>
</div>

---

## ✨ Fitur Unggulan

### 👋 Sistem Welcome & Goodbye
- Template **per grup**, gak dipaksa semua grup sama.
- `@user` buat tag member baru, `@group` buat nama grup.
- Setup lewat chat, gak perlu ngedit file: `.setwelcome Selamat datang @user di @group! 🎉`
- `.welcome` buat lihat template yang aktif, `.setgoodbye` buat pesan perpisahan.
- `.welcome reset` atau `.welcome goodbye reset` buat matiin template lagi, cuma nyentuh grup itu.

### 🎮 Game Interaktif

| Game | Cara main | Poin menang |
|---|---|---|
| Quiz | `.quiz start` → jawab di chat | +3 |
| Tebak Angka | `.tebakangka start` → tebak 1–100 | +2 |
| Tebak Kata | `.tebakkata start` → pecahkan kata acak | +3 |
| Math Challenge | `.math start` → jawab aritmatika | +3 |
| Suit | `.suit batu` (melawan bot) | +2 |
| TicTacToe | `.tictactoe start` → `.tictactoe join` → `.tictactoe 5` | +5 |
| Sambung Kata | `.skata` → `.skata` (ikut) → `.skata start` → jawab langsung di chat | +50 |
| Werewolf | `.ww` (ikut) → `.ww start` → aksi malam via DM, voting siang | — |

Tiap game punya timer sendiri (30–60 detik). Kalau gak ada yang jawab sampai waktu habis, bot ngasih tahu dan state game-nya dibuang — gak nyangkut di memori.

### 📊 Poin & Leaderboard Member
- **Poin pasif**: setiap pesan biasa (bukan command) = +1 poin buat pengirimnya.
- **Poin aktif**: menang game = bonus poin sesuai tabel di atas.
- `.points` → poin sendiri (atau tag temen: `.points @user`).
- `.points top` → leaderboard 10 teratas grup, lengkap dengan mention.


## 🌍 Moonveil World — RPG Persisten

Moonveil World adalah dunia RPG persisten di dalam bot. Pemain bisa daftar, tebang pohon, mulung sampah, tambang emas, mancing, berburu, kerja jadi dokter atau maling, craft item, beli/jual di toko, simpan uang di bank, transfer Mooncoin ke pemain lain, dan masuk dungeon.

### Mata Uang
- **Mooncoin (MC)**: mata uang RPG, terpisah dari poin chat/game. Dimulai dengan 100 MC.
- **Poin chat**: dapat dari ngobrol biasa, dipakai buat leaderboard aktivitas.
- **Poin game**: dapat dari menang game, dipakai buat leaderboard game.

### Gathering
| Command | Hasil | Cooldown | Stamina |
|---|---|---|---|
| `.nebang` | Kayu 🪵 | 1 jam | 15 |
| `.mulung` | Sampah 🗑️, besi ⚙️, plastik 🥤 | 1 jam | 10 |
| `.mining` | Batu 🪨, coal ⚫, emas 🪙, permata 💎 | 2 jam | 20 |
| `.mancing` | Ikan 🐟, lobster 🦞, gurita 🐙 | 1 jam | 10 |
| `.berburu` | Daging 🥩, kulit 🟫, taring 🦷 | 2 jam | 25 |

### Ekonomi
- `.inventory` — liat isi tas
- `.jual <item> [qty]` — jual resource ke toko (pedagang dapet bonus 10%)
- `.beli <item> [qty]` — beli item dari toko (pedagang dapet diskon 10%)
- `.toko` — daftar harga toko
- `.bank simpan/tarik <jumlah>` — simpan/tarik MC di bank
- `.transfer @user <jumlah>` — kirim MC ke pemain lain (atomic, max 1 juta)

### Job & Skill
| Job | Unlock | Keahlian |
|---|---|---|
| Penebang 🪓 | Level 1 | Bonus tebang +50% |
| Pedagang 🧳 | Level 2 | Diskon beli 10%, bonus jual 10% |
| Dokter 🩺 | Level 3 | Merawat pemain lain (`.heal @user`) |
| Penambang ⛏️ | Level 4 | Bonus mining +50% |
| Maling 🥷 | Level 5 | Mencuri MC dari pemain (opt-in target) |

- `.job` — liat daftar job
- `.job pilih <id>` — pilih job
- `.kerja` — kerja sesuai job (cooldown 4 jam)
- `.heal` — istirahat pulihkan HP/stamina (cooldown 1 jam)
- `.heal @user` — dokter merawat pemain lain (butuh job dokter + persetujuan pasien via `.healconsent on`)
- `.healconsent [on|off]` — atur persetujuan dirawat dokter

### Crafting & Equipment
- `.craft <recipe>` — craft item dari resource
  - sword: 5 besi + 2 kayu → Pedang ⚔️
  - bow: 5 kayu + 1 taring → Busur 🏹
  - potion: 3 sampah + 2 plastik → Ramuan 🧪
  - pickaxe: 3 besi + 5 batu → Kapak tambang ⛏️
  - fishingrod: 3 kayu + 3 plastik → Pancing 🎣
- `.equip <item>` — pasang item ke equipment slot
- `.useitem <item>` — pakai item (potion: +50 HP)
- `.pet [feed]` — liat/kasih makan peliharaan

### Quest
- `.quest` — liat daftar quest
- `.quest claim <id>` — klaim reward quest
  - gather5: kumpul 5 kayu → +100 MC, +30 EXP
  - mine3: kumpul 3 batu → +80 MC, +25 EXP
  - fish2: kumpul 2 ikan → +60 MC, +20 EXP
  - hunt1: kumpul 1 taring → +150 MC, +40 EXP

### Adventure & Dungeon
- `.adventure` — petualangan acak (cooldown 4 jam): harta, monster, NPC, jebakan, kuil
- `.dungeon` — masuk dungeon, lawan monster turn-based (cooldown 6 jam)

### Maling (Opt-in)
- `.stealoptin [on|off]` — atur status opt-in sebagai target maling
- `.maling @user` — curi MC dari pemain yang udah opt-in (max 50 MC, cooldown 6 jam)
- Pemain yang belum opt-in **gak bisa dijadiin target**. Ini wajib buat lindungi pemain.

### Dokter (Consent)
- `.healconsent [on|off]` — atur persetujuan dirawat dokter
- `.heal @user` — dokter merawat pemain yang sudah consent (butuh job dokter, cooldown 1 jam, stamina 15)
- Pemain yang belum consent **gak bisa dirawat**. Mirip opt-in maling, ini lindungi pemain.

### Info & Sosial
- `.rpg` — menu RPG lengkap
- `.rpgdaftar` — daftar akun Moonveil World
- `.profile` — profil karakter (level, HP, MC, job, W/L/D)
- `.rpgleaderboard` — peringkat pemain
- `.dailyrpg` — klaim hadiah harian (cooldown 24 jam)

### Alur Game Loop
1. `.rpgdaftar` → daftar, dapet 100 MC
2. `.nebang` → dapet kayu, EXP, habis stamina
3. `.jual kayu 5` → jual kayu, dapet MC
4. `.beli potion` → beli ramuan
5. `.adventure` → petualangan, dapet MC/EXP
6. `.job pilih penebang` → pilih job, bonus gather
7. `.kerja` → kerja, dapet MC + EXP
8. `.craft sword` → craft pedang dari besi+kayu
9. `.equip sword` → pasang pedang
10. `.dungeon` → masuk dungeon, lawan monster


### 📈 Statistik Pesan Member
- **Hitungan murni**: `.count` menghitung pesan member di grup aktif, gak dicampur poin game.
- `.count` → jumlah pesan sendiri, atau tag/reply temen buat lihat punya dia.
- `.count top 10` → peringkat pesan grup, isi angkanya 1 sampai 20.
- Hitungan mulai dari versi ini jalan, chat lama sebelum fitur aktif gak ikut dihitung. Datanya di `message-counts.json` dan gak masuk Git.

### 🛡️ Admin Tools
`.add`, `.kick`, `.promote`, `.demote`, `.mute`, `.unmute`, `.setsubject`, `.setdesc`, `.tagall`, `.link`, `.warn`/`.unwarn`, dan `.broadcast` (khusus owner). Semua command admin **dicek dua lapis**: yang ngetik harus admin/owner grup, DAN bot-nya sendiri harus admin kalau mau eksekusi aksi grup.

### 🤖 Auto-Reply Trigger
`.addtrigger Halo|Halo juga! Ada yang bisa dibantu?` — bisa juga pakai media: reply ke sticker/gambar/video, atau lampirin langsung sambil nulis caption `.addtrigger trigger`, jadi bisa bikin auto-reply sticker. Semua tersimpan per grup, bisa dihapus lewat `.deltrigger`.

### Catatan dan todo pribadi

`.catatan tambah <isi>` menyimpan catatan. `.catatan todo <isi>` atau `.todo <isi>` membuat tugas. `.catatan list`, `.notes`, atau `.todo` menampilkan daftar milik pengirim. `.catatan selesai <id>` membalik status **todo**; `.catatan hapus <id>` menghapus satu item. ID harus bilangan bulat positif, bukan potongan teks.

Perintah boleh dipanggil dari grup, tapi daftar dan konfirmasi hanya dikirim ke DM pengirim, tanpa kutipan. Kalau DM gagal, bot tidak mengirim isi catatan ke grup. **Ketik isi sensitif di DM sejak awal:** pesan yang sudah diketik di grup tetap terlihat oleh anggotanya. Catatan lama tetap memakai `notes.json`; akun LID dan nomor telepon tidak digabung berdasarkan kemiripan angka.

### 📥 Downloader & Tools

**Pinterest:** ketik `.pin <link>` untuk satu Pin publik, bukan board atau profil. Bot mengambil foto atau MP4 langsung; untuk HLS Pinterest dengan audio terpisah, bot menggabungkan kedua track tanpa encode ulang. Video maksimal 32 MiB, foto 8 MiB, hingga 4 slide. Link privat, playlist terenkripsi, dan Pin yang diblokir Pinterest tidak diunduh. Bot tidak mengganti video gagal dengan thumbnail.

**Stiker suara:** kirim video MP4 dengan caption `.s` atau `.sticker`, atau reply video dengan perintah itu. Audio video ikut di satu stiker dari 5 detik pertama; tap ikon suara di WhatsApp yang mendukung fitur ini. Foto dan video tanpa track audio tetap jadi stiker biasa. Pakai `.s --mute` untuk mematikan suara. Input maksimal 25 MiB. URL pada perintah stiker hanya untuk gambar publik.

Kedua fitur perlu `ffmpeg` dan `ffprobe` di PATH proses bot (atau set `FFMPEG_BIN` dan `FFPROBE_BIN`). Stiker suara perlu encoder `libwebp` dan `libopus`. Format stiker suara mengikuti temuan interoperabilitas di [Baileys #2932](https://github.com/WhiskeySockets/Baileys/issues/2932); bisa berubah kalau WhatsApp mengubah protokol.
TikTok (tanpa watermark), YouTube MP3/video, Instagram, pencarian YouTube, sticker maker (caption `.sticker` atau `.s`, reply, atau URL), konversi sticker ke gambar, video ke MP3, harga crypto + TP/SL otomatis, top gainer/loser 24 jam, cuaca tanpa API key, berita Indonesia, berita anime, gambar random, dan polling/voting.

---

## 🏗️ Arsitektur Proyek

Satu proses Node.js menjalankan socket WhatsApp, antrean pesan, handler, dan pekerjaan latar belakang. `src/lib` berisi modul bersama; `src/commands/main` berisi handler. Data runtime disimpan lokal, tanpa database eksternal.

```mermaid
flowchart TB
    subgraph WA["WhatsApp"]
        SRV[Server WhatsApp]
    end

    subgraph PROC["Proses Node.js (dijaga PM2)"]
        SOCK["makeWASocket<br/>Baileys 6.7.24"]
        GUARD["Guard Global<br/>unhandledRejection<br/>uncaughtException"]
        UPS["messages.upsert"]
        QUEUE["FIFO per chat<br/>maks 4 pesan berjalan secara global"]
        HM["handleMessage()<br/>filter · poin pasif<br/>trigger · parse command"]
        CL["CommandLoader<br/>lazy-load + hot-reload"]
        CMDS["Handler<br/>src/commands/main"]

        subgraph LIB["src/lib — Fondasi"]
            DB["database.js"]
            CACHE["cache.js<br/>TTL + write-behind<br/>+ tulis atomik"]
            PERM["permissions.js"]
            MSGH["message.js"]
            APIM["api-manager.js"]
            MON["performance-monitor.js"]
            HEALTH["connection-health.js"]
            ARSP["autoresponder.js"]
            TIME["time.js"]
        end

        BG["Background Polling<br/>alert harga · jadwal · ultah"]
    end

    subgraph STORE["File JSON (root proyek)"]
        FILES["points · welcome · schedules<br/>alerts · birthdays · autoresponder<br/>polls · warnings · portfolio"]
    end

    SRV <-- "WebSocket" --> SOCK
    SOCK --> UPS --> QUEUE --> HM
    HM --> CMDS
    HM --> ARSP
    CL --> CMDS
    CMDS --> DB
    DB --> CACHE
    CACHE --> FILES
    SOCK -.-> BG
    BG --> DB
    GUARD -.->|"restart bersih"| SOCK
    HEALTH -.-> SOCK
```

### Modul per Modul

| Modul | Fungsi |
|---|---|
| `index.js` | Titik masuk. Bikin socket Baileys, nyambungin event (`messages.upsert`, `group-participants.update`, `connection.update`), atur reconnect + backoff, jalankan polling latar belakang, pasang guard biar proses gak mati mendadak. |
| `config.js` | Sumber kebenaran semua konstanta: nama bot, prefix, interval polling, poin game, limit validasi, daftar file database. |
| `src/lib/command-loader.js` | Lazy-load command (gak semua dimuat di awal), hot-reload saat file diubah (chokidar), hitung statistik. |
| `src/lib/cache.js` | Lapisan I/O utama. Cache in-memory ber-TTL, tulis ke disk lewat **batch writer tiap 2 detik** (write-behind) dan **tulis atomik** (file sementara → rename). Kalau nemu JSON korup, file-nya dibackup dulu. |
| `src/lib/database.js` | API penyimpanan JSON: `load`, `save`, `get`, `set`, `updateNested`, `batchUpdate`, `search`, `getStats`. |
| `src/lib/permissions.js` | Normalisasi JID (buang device suffix `:12`, pisahkan LID vs nomor HP), cek owner/admin grup/admin bot, resolver target (mention/reply/nomor HP), `phoneToJid` yang paham `08xx` → `628xx`. |
| `src/lib/message.js` | Buka bungkus pesan: ephemeral, view-once, dokumen dengan caption, pesan diedit, quoted message. |
| `src/lib/api-manager.js` | Axios dengan connection pooling, rate limit per domain (jendela 1 menit), retry exponential backoff, cache respons API. |
| `src/lib/autoresponder.js` | Penyimpanan trigger + media. Path media **ketat**: gak bisa keluar dari `uploads/triggers` (ada unit test-nya). |
| `src/lib/connection-health.js` | Pantau kesehatan koneksi, hitung upaya reconnect, delay backoff eksponensial (5 detik → maks 60 detik, maks 10x coba). |
| `src/lib/performance-monitor.js` | Metrik runtime: jumlah pesan, waktu respons command, memori/CPU, rasio hit cache. Tampil lewat `.performance`. |
| `src/lib/time.js` | Semua waktu pakai `Intl.DateTimeFormat` sesuai `TIMEZONE` (default `Asia/Jakarta`). Zona waktu salah → fallback UTC, bukan crash. |
| `src/lib/command-catalog.js` | Bikin teks menu otomatis dari metadata command. Command baru langsung muncul di menu. |

### Alur Pesan Masuk

```mermaid
sequenceDiagram
    participant W as WhatsApp
    participant S as Baileys Socket
    participant H as handleMessage
    participant P as permissions
    participant D as Database (poin)
    participant T as Trigger Store
    participant C as Command

    W->>S: pesan masuk
    S->>H: messages.upsert (notify)
    H->>H: skip status@broadcast & newsletter
    H->>H: skip pesan sendiri (fromMe)
    H->>P: getSender (normalisasi JID)
    H->>D: addPoint +1 (pasif, hanya pesan biasa)
    H->>T: cek trigger auto-reply grup
    alt cocok trigger
        T-->>W: kirim respons (teks/media/forward)
    end
    alt diawali prefix "."
        H->>C: eksekusi via CommandLoader
        C-->>W: respons command
    end
```

Pesan dari chat yang sama diproses berurutan. Chat berbeda berbagi batas global `MAX_CONCURRENT_MESSAGES` (default 4). Unduhan lama bisa menahan pesan berikutnya di chat yang sama; chat lain jalan selama slot masih tersedia.

### ERD — Gambaran penyimpanan inti

```mermaid
erDiagram
    POINTS {
        string group_jid PK
        string member_jid PK
        int points
    }
    WELCOME {
        string group_jid PK
        string welcome_text
        string goodbye_text
    }
    SCHEDULES {
        string group_jid PK
        string schedule_id PK
        string time_hhmm
        string message
        string last_sent_date
    }
    ALERTS {
        string user_jid PK
        string symbol
        float price
        string direction
    }
    BIRTHDAYS {
        string user_jid PK
        string date_mmdd
        string groups
        string last_sent_date
    }
    AUTORESPONDER {
        string group_jid PK
        string trigger_key
        string response
    }
    POLLS {
        string group_jid PK
        string question
        string options
        string votes
    }
    WARNINGS {
        string group_jid PK
        string member_jid PK
        int count
    }
    PORTFOLIO {
        string user_jid PK
        string coins
    }

    POINTS ||--|| WELCOME : "per grup"
    POINTS ||--|| SCHEDULES : "per grup"
    POINTS ||--|| AUTORESPONDER : "per grup"
    POINTS ||--|| POLLS : "per grup"
    POINTS ||--|| WARNINGS : "per grup"
    ALERTS ||--|| BIRTHDAYS : "per pengguna"
    ALERTS ||--|| PORTFOLIO : "per pengguna"
```

Diagram merangkum entitas utama, bukan schema SQL. Daftar file lengkap ada di `config.js`: aktivitas grup, sewa, catatan, dunia RPG, guild, serta data operasional yang digambar di atas. Simpan cadangan runtime di luar repo dan batasi aksesnya. Catatan dan transaksi RPG menulis file sementara, melakukan `fsync`, lalu rename; operasi pada file yang sama diantrikan di satu proses. Jangan jalankan dua instance menulis folder data yang sama.

### Siklus Hidup Koneksi

Kalau WhatsApp belum bisa mendekripsi pesan grup, Baileys meminta kirim ulang lewat protokolnya. Bot tidak menghapus file sesi dari log error. Log tetap mencatat kegagalan akhir tanpa membuang data kunci sesi ke output. Kalau gagal berulang di satu grup, cek koneksi perangkat tertaut dan coba pesan baru sebelum mereset sesi.

```mermaid
flowchart LR
    OPEN["koneksi terbuka"] --> JALAN["bot normal"]
    JALAN -->|disconnect| CEK{"kenapa?"}
    CEK -->|logged out| EXIT0["exit 0<br/>PM2 berhenti<br/>scan QR ulang"]
    CEK -->|error lain| BACKOFF["hitung delay<br/>5s → 10s → 20s<br/>maks 60s"]
    BACKOFF --> COBA["coba sambung"]
    COBA -->|berhasil| JALAN
    COBA -->|"gagal 10x"| EXIT1["exit 1<br/>PM2 restart"]
```

Poin pentingnya: **logout (sesi mati) gak dibuat restart terus-terusan** sama PM2, karena restart gak bakal nolong — sesinya udah hilang dan harus pairing ulang manual. Sebaliknya, error jaringan biasa di-restart pakai backoff, dan kalau benar-benar gagal terus, proses keluar dengan kode 1 supaya PM2 ambil alih.

---

## 🚀 Cara Install

### Kebutuhan

| Kebutuhan | Versi | Catatan |
|---|---|---|
| Node.js | **20+** (disarankan 24) | Node 12 gak bakal jalan |
| npm | 10+ | bawaan Node |
| RAM | Ukur pada beban sendiri | Proses FFmpeg dan parsing PDF ikut memakai memori |
| Disk | Sisakan ruang untuk dependensi, media, log, dan backup | Pantau ukuran folder di produksi |
| Akun WhatsApp | 1 sesi per proses | Jangan berbagi `session/` dengan proses lain |

### Langkah-langkah

```bash
# 1. Ambil kodenya
git clone https://github.com/el-pablos/simple-whatsapp-bot.git
cd simple-whatsapp-bot

# 2. Pasang dependensi
npm install

# 3. Siapkan konfigurasi
cp .env.example .env
nano .env   # isi OWNER_NUMBER (format internasional, angka aja, misal 6281234567890)

# 4. Jalankan buat tes
npm start
```

### Tautkan WhatsApp pertama kali

- **Pairing code (default):** isi `PAIRING_PHONE` di `.env` dengan nomor akun WhatsApp bot dalam format internasional. Jalankan `npm start` di terminal pribadi. Di HP, buka **WhatsApp → Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon**, lalu masukkan kode dari terminal.
- **QR code:** set `PAIRING_MODE=qr` di `.env`, jalankan `npm start`, lalu scan QR lewat **Perangkat tertaut → Tautkan perangkat**. `PAIRING_PHONE` gak diperlukan.

Bot baru tertaut kalau terminal menampilkan `Moonveil is ready!` (nama menyesuaikan `BOT_NAME`). Keluar dengan `Ctrl+C`, lalu lanjutkan lewat PM2. Restart pakai sesi tersimpan di `session/`, tanpa minta kode ulang. Jangan unggah kode, QR aktif, atau file sesi.

> Screenshot pairing tidak dipublikasikan. Kode dan QR termasuk informasi akses akun.

---

## 🏭 Jalanin di Produksi dengan PM2

Udah disiapin `ecosystem.config.js`, jadi gak perlu ngetik command PM2 panjang-panjang.

```bash
# Install PM2 sekali aja
npm install -g pm2

# Jalankan bot
pm2 start ecosystem.config.js

# Cek status & log
pm2 list
pm2 logs moonveil-bot

# Biar hidup lagi kalau VPS restart
pm2 save
pm2 startup   # ikuti perintah yang muncul
```

<div align="center">
<img src="docs/ss/ss-pm2.png" alt="PM2 status" width="720"/>
<p><i>Cuplikan status PM2, tanpa detail host atau akun. Status online bukan bukti command dibalas.</i></p>
</div>

Isi `ecosystem.config.js` dan alasannya:

| Opsi | Nilai | Alasan |
|---|---|---|
| `interpreter` | Node 24 spesifik | gak ikut node sistem yang bisa jadi v12 |
| `max_memory_restart` | 700MB | jaring pengaman kalau ada kebocoran memori |
| `exp_backoff_restart_delay` | 200ms | kalau mati terus, jedanya makin panjang |
| `stop_exit_codes` | `[0]` | exit 0 = **berhenti beneran** (logout WA), gak usah di-restart otomatis |
| `kill_timeout` | 10 detik | waktu buat flush data JSON ke disk sebelum mati |

Semantik keluar prosesnya jelas:

- **Exit 0** → stop normal, sesi WA logout, atau pairing belum selesai saat koneksi ditutup. Pairing baru dijalankan manual di terminal, bukan lewat PM2.
- **Exit 1** → koneksi gagal terus / error fatal. PM2 **restart** otomatis.
- **SIGINT/SIGTERM** → shutdown rapi: timer dihentikan, data pending di-flush ke disk, baru proses mati. Poin dan jadwal gak ilang.

DM gangguan hanya memuat jenis kejadian dan, untuk perintah, nama perintah terdaftar. Tidak ada kutipan, isi pesan, identitas pengirim/grup, atau detail exception. Bot mencoba paling sering sekali per 10 detik; kejadian yang sama ditahan 5 menit. Tidak ada antrean atau kirim ulang. Kalau pengiriman macet, proses fatal menunggu maksimal 1,5 detik sebelum shutdown; perintah lain tidak menunggu.

Mau lihat kesehatan bot dari WhatsApp? Kirim `.performance` — bot lapor uptime, jumlah pesan, rata-rata waktu respons, rasio hit cache, dan pemakaian memori.

---

## ⚙️ Konfigurasi (.env)

| Variabel | Wajib? | Default | Penjelasan |
|---|---|---|---|
| `OWNER_NUMBER` | ✅ | — | nomor HP pemilik, format internasional tanpa `+`. Jadi owner penuh. |
| `OWNER_JIDS` | ❌ | kosong | JID tambahan (misal LID), pisah koma |
| `OWNER_ERROR_ALERTS` | ❌ | `true` | `false` mematikan DM gangguan perintah/proses. Tujuan: `OWNER_NUMBER`, atau JID pribadi valid pertama di `OWNER_JIDS`. Tanpa tujuan atau koneksi aktif, tidak dikirim. |
| `BOT_NAME` | ❌ | `Moonveil` | nama yang muncul di log |
| `OWNER_NAME` | ❌ | `Moonveil` | tampil di `.owner` |
| `OWNER_GITHUB` | ❌ | `el-pablos` | username GitHub di `.owner` |
| `COMMAND_PREFIX` | ❌ | `.` | prefix command |
| `PAIRING_MODE` | ❌ | `code` | `code` atau `qr`; cuma dibaca saat belum ada sesi tertaut |
| `PAIRING_PHONE` | Untuk pairing code | kosong | nomor WhatsApp bot, bukan nomor owner; format internasional |
| `SESSION_NAME` | ❌ | `session` | folder sesi Baileys |
| `TIMEZONE` | ❌ | `Asia/Jakarta` | dipakai jadwal & ulang tahun |
| `YTDLP_PATH` | ❌ | `yt-dlp` | opsional, buat `.yt` (video YouTube) |

> 🔒 `.env` dan folder `session/` **sudah masuk `.gitignore`** — dan ini diuji otomatis di unit test, bukan cuma janji di dokumen. Data poin, trigger, dan sesi login juga di-ignore karena isinya data pribadi.

---

## 🧪 Testing

Tes unit, pipeline, dan pairing jalan pakai test runner bawaan Node — gak perlu install Jest:

```bash
npm test
```

<div align="center">
<img src="docs/ss/ss-test.png" alt="Unit test" width="620"/>
<p><i>Cuplikan output suite di worktree. Tidak terhubung ke chat WhatsApp.</i></p>
</div>

Yang dites (semua beneran jalan, bukan tempelan):

- **Cache atomik**: tulis → flush → baca ulang = data utuh, gak ada file `.tmp` nyasar.
- **File korup**: JSON rusak dibackup dulu (`.corrupt-<timestamp>`), gak langsung kebuang.
- **Write-behind**: `setJson` langsung kebaca di `getJson` berikutnya (gak baca data basi).
- **Permission & JID**: normalisasi device suffix, LID ≠ nomor HP, format nomor Indonesia.
- **Path traversal**: media auto-reply gak bisa ngeluarin file dari luar folder uploads.
- **Command catalog**: nama command `../` dan kawan-kawan ditolak.
- **Game state**: timer game pasti di-cleanup, `sendMessage` di dalam timer wajib ada `.catch`.
- **Guard global**: `unhandledRejection` & `uncaughtException` terpasang, exit code logout vs retry kebedain.
- **PM2**: config valid, `stop_exit_codes` benar, cuma 1 instance.
- **Keamanan**: `.env`, `session/`, dan semua file data di-ignore git; gak ada token bocor ke kode.

---

## 📚 Referensi Command

<div align="center">
<img src="docs/ss/ss-help.png" alt="Metadata command" width="620"/>
<p><i>Metadata tiap command kebaca otomatis dari file-nya.</i></p>
</div>

### Dasar
| Command | Fungsi |
|---|---|
| `.menu` | Daftar command lengkap |
| `.help <nama>` | Bantuan detail per command |
| `.ping` | Cek bot masih hidup |
| `.owner` | Info pemilik bot |

### Grup & Admin *(admin grup)*
| Command | Fungsi |
|---|---|
| `.add <nomor>` | Masukin member baru |
| `.kick @user` | Keluarin member |
| `.promote` / `.demote` | Naik/turun admin |
| `.mute` / `.unmute` | Kunci/buka grup |
| `.setsubject` / `.setdesc` | Ganti nama/deskripsi grup |
| `.tagall [pesan]` | Tag semua member |
| `.link` | Ambil link undangan grup |
| `.warn` / `.unwarn` | Kasih/hapus peringatan |
| `.welcome` / `.setwelcome` / `.setgoodbye` | Atur pesan datang & perpisahan, termasuk reset |
| `.schedule` | Pesan otomatis harian |
| `.broadcast <pesan>` | Siar ke semua grup *(owner)* |

### Game *(semua member)*
| Command | Fungsi |
|---|---|
| `.quiz` | Kuis pengetahuan umum |
| `.tebakangka` | Tebak angka 1–100 |
| `.tebakkata` | Pecahkan kata acak |
| `.math` | Tantangan aritmatika |
| `.suit` | Suit melawan bot |
| `.tictactoe` | XO dua pemain |
| `.skata` / `.sk` | Sambung kata, jawab langsung di chat |
| `.ww` / `.werewolf` | Werewolf: peran rahasia via DM, mulai dari 2 pemain |
| `.sewa` | Lihat harga sewa bot dan cek status |
| `.sewaadd` / `.sewalist` | Owner: kelola sewa grup |
| `.groupid` | Dapatkan ID grup buat dikirim ke owner (admin only) |
| `.points` / `.points top` | Poin gabungan chat & game |
| `.count` / `.count top` | Jumlah pesan member (hitungan murni) |

### Checkout Sewa & JadiBot

**Default OFF.** `.sewa cek`, `.sewaadd`, `.sewalist`, dan `.groupid` tetap bisa dipakai seperti sebelumnya. Order yang sudah masuk bisa dipulihkan walau checkout baru ditutup.

- `.sewa` mulai dari grup; di DM pakai `.sewa <ID grup>`. Paket tetap Rp5.000/7 hari, Rp10.000/30 hari, dan Rp20.000/60 hari. Akses buyer dan bot dicek sebelum detail transfer dan sebelum aktivasi.
- `.jadibot` pakai Rp5.000/7 hari atau Rp20.000/30 hari di fixture; konfirmasi durasi bulanan dan kapasitas pilot sebelum dijual. Satu slot direservasi sebelum Payment Details dikirim. Draft kosong lepas setelah 24 jam; bukti/order yang sudah masuk tidak dibuang.
- Lanjut di DM: pilih paket dan metode via tombol atau **reply** angka ke prompt yang benar. Balas Payment Details dengan JPG/PNG/WebP (foto atau dokumen, maks. 5 MiB) atau caption `.bukti <ID order>`. Setelah diterima, tekan Konfirmasi Pembayaran atau `.konfirmasi <ID order>`. Jangan kirim bukti, kode pairing, OTP, atau PIN ke grup.
- Approver yang didaftarkan terpisah dari akun bot cek nominal, penerima dan referensi mutasi. DM `.acc <ID order>`, lalu reply prompt itu dengan referensi mutasi yang unik. Kalau identitas transaksi tidak pasti, jangan approve. `.tolak <ID order>` tidak memicu refund. Slip Moonveil Editoria `AKTIF` dikirim ke buyer setelah akses grup terpasang atau worker JadiBot benar-benar siap.

**Invoice aktivasi Sewa:** `.sewaadd <ID grup atau tag grup> <ID paket>` wajib menyebut satu grup tujuan. Setelah masa sewa tersimpan, banner **Sewa Aktif** dikirim sekali ke grup tujuan, bukan ke chat asal. Banner yang gagal atau belum pasti nggak dikirim ulang otomatis. `.sewaadd` dan aktivasi checkout mengirim invoice via DM, terpisah dari banner dan slip buyer. Isi cuma ref aktivasi, grup tujuan, paket, waktu aktif/akhir WIB dan status. Set satu JID pribadi di `SEWA_BILLING_OWNER_JID` untuk DM owner billing; jika kosong, tidak ada fallback ke owner `.groupid` atau akun bot. Penerima admin harus masuk `SEWA_INVOICE_ADMINS` (`GROUP_ID=JID`, dipisah koma) **dan** masih berstatus admin di metadata terbaru grup tujuan. Alias yang belum bisa dipastikan dan role yang sudah berubah ditahan.

`activationInvoices` di `sewa.json` menyimpan bukti renewal dan status per penerima: `held` (belum lolos verifikasi), `uncertain` (percobaan dicatat sebelum kirim, hasil belum pasti), atau `relayed` (transport mengembalikan ID yang cocok; bukan bukti dibaca). Status `held`/`uncertain` tidak dikirim ulang otomatis. Penyimpanan durasi tidak di-rollback hanya karena DM gagal. Backup `sewa.json` **dan** `.rental/`, termasuk `sewa-invoice-history.json` untuk invoice dari grup yang row sewanya sudah dibersihkan. Pakai fallback yang memahami receipt ini; jangan balik ke penulis lama yang bisa menambah renewal saat replay.

**Recovery operator:** `.ordercek <ID order>` di DM approver menunjukkan pembayaran, layanan, relay notice/slip, dan receipt bila ada. `uncertain` berarti sistem tidak tahu hasil relay; cek DM penerima dan mutasi, **jangan auto-resend** atau approve ulang. Transfer terlambat ditahan untuk verifikasi dan penyelesaian manual. Kalau sudah `verified` tapi grup atau worker belum siap, perbaiki target **yang sama** lalu pakai `.sewa lanjut <ID>` (buyer/approver) atau `.jadibot lanjut <ID>` (buyer). Jangan minta bayar ulang atau pindahkan order. Approver bisa `.jadibot cabut <ID>` di DM untuk menghentikan bot buyer, tanpa refund otomatis. Buyer bisa melepas perangkat tertaut dari HP; masa aktif tidak reset saat re-link. Pesan dari nomor yang sedang menjadi bot (`fromMe`) tidak dijalankan sebagai command.

**Runtime:** set GoPay, BCA, nama pemilik dan approver di env privat main, bukan `.env.example`, Git, fixture atau log. Jangan menyalin env atau order store ke bundle JadiBot. `sewa.json` tetap menyimpan expiry lama; jangan jalankan versi lama dan baru pada file yang sama. Checkout butuh Linux dan `flock` di filesystem lokal. Bukti dan order tersimpan di `.rental` privat; tetapkan retention dan perlindungan backup sebelum live. Commit Git bukan lokasi recovery data.

**Gate JadiBot:** `JADIBOT_SANDBOX_ROOT` harus menunjuk bundle Linux root-owned berisi versi kode yang sama dengan main dan dependensi yang bersih, `/bin/node` dan shared libraries, `/state` kosong, dan konfigurasi DNS/TLS minimal yang disetujui. Jangan bind seluruh checkout atau host secrets. Launcher memakai mount read-only, chroot nonroot dan PID/IPC namespace dengan batas resource; saat belum siap jangan buka penjualan. Worker pilot memakai allowlist command, bukan salinan semua hak owner. Tes offline memakai Linux dengan namespace/chroot yang diizinkan dan WA/CDN sintetik. Validasi bundle, jaringan, pairing, tombol dan slip dari HP penerima masih UAT terpisah.

**Rollback:** tutup checkout baru dulu. Backup/reconcile `sewa.json`, order, bukti, dan state tenant secara privat; jangan hapus order atau receipt referensi. Drain worker terpengaruh sebelum rollback ke versi yang belum bisa mensupervisi tenant, lalu cek order `verified` yang tertahan secara manual. Jangan menyalakan dua proses untuk sesi WA yang sama.

### Lain-lain
| Command | Fungsi |
|---|---|
| `.poll` / `.vote` / `.pollresult` | Voting grup |
| `.birthday` | Pengingat ulang tahun |
| `.libur` | Lima libur nasional terdekat menurut SKB 2025–2027, termasuk hari ini di WIB. Tidak termasuk cuti bersama. |
| `.ultah 17 agustus [tahun]` / `.ultah 17-08-2000` | Hitung mundur ulang tahun (WIB), zodiak, dan usia jika ada tahun. Tidak menyimpan pengingat. Untuk 29 Februari, hitung ke 29 Februari berikutnya. |
| `.zodiak 17 agustus` / `.zodiak 17 8` | Zodiak dan elemen dari tanggal lahir |
| `.addtrigger` / `.deltrigger` / `.listtriggers` / `.autoresponder` | Kelola auto-reply |
| `.coin` / `.topgainers` / `.toplosers` / `.portfolio` / `.alert` | Crypto |
| `.weather` | Cuaca (tanpa API key) |
| `.qr https://example.org` | PNG dari teks atau URL, maksimal 1.000 byte UTF-8. Bot tidak membuka tautan yang diketik. |
| `.hitung sqrt(144)` / `.hitung 100 km ke mile` / `.hitung 100 USD ke IDR` | Hitung skalar, konversi satuan, atau kurs referensi. Untuk desimal, gunakan titik atau koma tanpa pemisah ribuan. |
| `.lokasi Monumen Nasional Jakarta` | Cari tempat umum di Indonesia, balasan berisi tautan OpenStreetMap. Teks pencarian dikirim ke Nominatim, jangan masukkan alamat pribadi. |
| `.gempa` | Gempa terbaru dari BMKG. Jika kolom potensi kosong, status tsunami tidak disimpulkan. |
| `.berita` / `.anime` | Berita Indonesia / anime |
| `.sticker` / `.s` / `.toimg` / `.img` / `.tomp3` | Stiker & konversi, media bisa dari caption, reply, atau URL |
| `.pdf info` / `.pdf extract 2` / `.pdf extract 1-3` | Tulis di caption dokumen atau reply PDF. Ekstraksi menghasilkan PDF baru, bukan teks. |
| `.pdf merge` | Reply PDF pertama dengan melampirkan PDF kedua. Tulis `.pdf merge` di caption. Urutan hasil: kutipan dulu, lalu lampiran. Maksimal 8 MiB per dokumen (termasuk hasil), 200 halaman total. |
| `.tarot [single/3/celtic/love/yes-no] [pertanyaan]` | 78 kartu tanpa pengulangan per bacaan. Tanpa mode: 3 kartu. Pertanyaan opsional, maksimal 300 karakter. |
| `.pinterest <link>` / `.pin <link>` | Unduh foto atau video dari satu Pin publik (`pinterest.com/pin/...` atau `pin.it`). Audio asli tetap di dalam MP4 kalau tersedia. |
| `.tiktok` / `.yt` | Unduh video publik; butuh `yt-dlp` di PATH PM2 atau `YTDLP_PATH` di `.env` |
| `.ytmp3` / `.ytsearch` | Unduh audio atau cari video YouTube |
| `.ig` | Foto/video dari embed publik postingan atau Reel Instagram; maksimal 10 item per command |
| `.igstory` | Nonaktif; Story yang minta login tidak dapat diunduh oleh bot |
| `.fb` | Downloader Facebook (eksperimental) |
| `.waifu` / `.cat` / `.dog` / `.wallpaper` / `.wikimedia` / `.canva` | Gambar & utilitas |
| `.performance` | Metrik bot *(admin)* |

---

## Panduan pakai dan uji di WhatsApp

Mulai dari `.ping`, lalu buka `.menu` dan `.help <command>`. Pakai akun kedua supaya event pesan benar-benar masuk: bot sengaja mengabaikan pesan yang dikirim oleh akun bot sendiri. Uji di grup percobaan atau DM pribadi. Jangan pakai nomor pelanggan, grup produksi ramai, atau dokumen yang berisi data asli hanya untuk tes.

- **Sambutan dan admin.** Admin bisa atur `.setwelcome Halo @user! Selamat datang di @group`. Masukkan akun uji, cek pesan sambutan benar-benar muncul. Cek `.count` setelah kirim beberapa pesan biasa. Cek `.h` dari akun admin, lalu dari member biasa; pemberitahuan mention perlu diperiksa di HP penerima, bukan cuma dari teks balasan.
- **Game dan ekonomi.** Coba `.quiz start`, `.tebakangka`, atau `.skata` di grup uji. Baca balasannya sebelum mengirim jawaban. Bandingkan `.points` dengan `.profile`: poin grup dan EXP RPG bukan angka yang sama. Daftarkan karakter pakai `.rpgdaftar`, lalu uji gathering dan jual hasilnya. `.apakah`, `.kapankah`, `.siapakah`, dan `.kerang` cocok buat main santai; hasilnya bukan nasihat atau prediksi.
- **Kalender dan informasi.** Cek `.gempa` terhadap sumber BMKG, termasuk waktu WIB dan pernyataan potensi tsunami. `.libur` hanya memuat tanggal resmi yang dicantumkan, `.ultah` tidak menyimpan jadwal, dan `.birthday` tetap buat pengingat. Untuk `.lokasi`, klik tautan dan pastikan pin cocok. Untuk kurs, cocokkan jenis mata uang dan satuan; angka referensi bukan kurs transaksi bank.
- **QR dan PDF.** Scan QR yang diterima dari perangkat lain, cocokkan isi asli. Coba dua PDF contoh dengan judul dan jumlah halaman berbeda. Uji `info`, `extract`, dan `merge`; unduh hasil, buka ulang, cek urutan dan jumlah halaman. Uji satu rentang di luar batas; bot harus memberi pesan validasi tanpa mengirim file.
- **Privasi.** Buat catatan contoh lewat DM. Minta daftar dari grup, pastikan hanya akun pengirim yang dapat DM. Ulangi dari akun lain dan cocokkan daftar tidak tertukar. Untuk notifikasi gangguan owner, gunakan fixture tes, bukan sengaja membuat proses produksi crash. Kalau DM penerima gagal, catatan tidak boleh muncul di grup sebagai cadangan.

**Baca bukti sesuai jenis tes.** PM2 online hanya membuktikan proses hidup. Log koneksi baru membuktikan akun tersambung. Probe BMKG, Nominatim, atau kurs dari VPS membuktikan rute HTTP dan parser, bukan pesan masuk di HP. Acceptance WhatsApp perlu bukti permintaan dan balasan dari akun uji, termasuk media yang bisa dibuka. Gambar di README merender keluaran lokal dan cuplikan status PM2; gambar itu bukan screenshot klien WhatsApp.

**Operator:** saat pindah versi, catat SHA sebelum dan sesudah. Jalankan suite di worktree dulu, lalu periksa diff, file yang di-ignore, dan target remote. Setelah restart, cari log baru sejak PID aktif, bukan `ready` dari log lama. Kalau tidak terkoneksi, cek status perangkat tertaut sebelum mereset sesi. Hentikan versi baru kalau terjadi gangguan; pertahankan folder sesi dan cadangan data dengan izin akses privat.

---

## 🔧 Troubleshooting

<details>
<summary><b>Kode atau QR kedaluwarsa / gak bisa pairing</b></summary>

Cek nomor internasional di `PAIRING_PHONE`, lalu jalankan ulang `npm start` dari terminal pribadi. Kalau kode tetap gagal, coba `PAIRING_MODE=qr`. Jangan hapus sesi yang masih aktif.
</details>

<details>
<summary><b>Bot diam, gak jawab command</b></summary>

Cek `pm2 logs moonveil-bot`. Kalau WhatsApp di HP mengonfirmasi sesi sudah logout, hentikan PM2, pindahkan folder sesi lama ke cadangan privat, lalu tautkan ulang dari terminal. Kalau `Max reconnect attempts`, cek jaringan sebelum menjalankan `pm2 restart moonveil-bot`.
</details>

<details>
<summary><b>Download TikTok/Instagram gagal</b></summary>

`.ig` hanya membaca embed publik; post privat, dihapus, atau embed yang tidak tersedia tidak bisa diambil. Carousel dibatasi 10 item per command supaya bot tidak membanjiri chat. `.igstory` tetap nonaktif. Kalau `.yt` menampilkan pesan login, YouTube menolak unduhan tanpa login dari server; restart bot tidak mengubah batasan itu.
</details>

<details>
<summary><b>Poin gak naik</b></summary>

Poin pasif cuma buat **pesan biasa**, bukan command. Bot juga harus online pas pesan dikirim. Cek `.points @user` buat lihat poin member lain.
</details>

<details>
<summary><b>File JSON korup setelah mati listrik</b></summary>

File ditulis **atomik** (file sementara → rename), jadi gak bakal korup setengah jadi. Kalau masih ada file korup dari versi lama, bot backup dulu ke `namafile.json.corrupt-<timestamp>` sebelum bikin baru — datanya masih bisa diselamatkan manual.
</details>

<details>
<summary><b>Bot restart terus-terusan</b></summary>

Cek `pm2 logs`. Kalau `Logged out`, itu bukan crash — itu sinyal harus scan QR ulang. Kalau error jaringan, backoff-nya jalan otomatis (5s → 60s).
</details>

---

## 📊 Statistik Repo

| Metrik | Nilai |
|---|---|
| Berkas sumber | Lihat `git ls-files "*.js"` |
| Modul JS di `src/lib` | 33 |
| Command dengan metadata aktif | 143, di luar alias |
| File database yang dikonfigurasi | 14 |
| Tes otomatis | Jalankan `npm test` untuk hasil revisi yang dipakai. |
| Dependensi runtime | 13 |
| RAM proses | Lihat `pm2 list` di deployment sendiri |
| Bahasa | JavaScript (CommonJS) |

<div align="center">
<img src="docs/ss/ss-git.png" alt="Riwayat commit" width="620"/>
<p><i>Riwayat commit — tiap perubahan dicatat satu per satu.</i></p>
</div>

<div align="center">
<img src="docs/ss/ss-tree.png" alt="Struktur src/" width="620"/>
<p><i>Cuplikan file yang menangani antrean pesan, kalender, PDF, dan alert.</i></p>
</div>

---

## 👥 Kontributor

<div align="center">

| | Kontributor | Peran |
|:---:|---|---|
| <img src="https://avatars.githubusercontent.com/rickyzakariap" width="56" alt="@rickyzakariap"/> | **[rickyzakariap](https://github.com/rickyzakariap)** | Pembuat asli `simple-whatsapp-bot` (upstream) |
| <img src="https://avatars.githubusercontent.com/el-pablos" width="56" alt="@el-pablos"/> | **[el-pablos](https://github.com/el-pablos)** | Maintainer fork — audit, hardening produksi, patch stabilitas, dokumentasi |

</div>

Kontribusi diterima. Caranya: fork → bikin branch (`feat/fitur-lu`) → pastikan `npm test` masih hijau → pull request. Satu commit satu maksud, jangan dicampur biar gampang di-review.

---

## 🔄 Sinkron dengan Upstream

```bash
git fetch upstream
git merge upstream/main --no-edit
npm test   # pastikan semua tes lulus
git push origin main
```

---

## ⚠️ Catatan Penting

- Proyek ini **tidak berafiliasi dengan WhatsApp/Meta**. Pakai sesuai kebijakan WhatsApp — bot buat ngelola grup sendiri itu risiko lu sendiri.
- Nomor bot bisa kena ban kalau dipakai spam/broadcast massal ke orang gak dikenal. `.broadcast` sengaja dibatasi khusus owner dan pakai jeda 1 detik per grup.
- Semua data (poin, trigger, jadwal) tersimpan **lokal di file JSON** — gak ada yang dikirim ke server pihak ketiga, kecuali API yang memang dipanggil (CoinGecko, Open-Meteo, dsb).

## 📄 Kredit & Lisensi

- **Upstream**: [rickyzakariap/simple-whatsapp-bot](https://github.com/rickyzakariap/simple-whatsapp-bot) — fondasi awal.
- **Library**: [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys), [PM2](https://pm2.keymetrics.io), [chokidar](https://github.com/paulmillr/chokidar), [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static), [axios](https://axios-http.com).
- **Lisensi**: MIT — bebas dipakai, dimodifikasi, dan didistribusikan. Sertakan atribusi aslinya.
- **Kamus KBBI** (`assets/kbbi.json`): berasal dari [sambungkatabot](https://github.com/syahrularranger/sambungkatabot) (MIT) — dipakai buat validasi jawaban sambung kata. Salinan lisensinya ada di `assets/KBBI-LICENSE.txt`.

---

<div align="center">

**Moonveil** · dibuat dengan ☕ dan sedikit obsesi ke stabilitas

*[lapor bug](https://github.com/el-pablos/simple-whatsapp-bot/issues) · [fork](https://github.com/el-pablos/simple-whatsapp-bot/fork) · [bintang](https://github.com/el-pablos/simple-whatsapp-bot/stargazers)*

</div>

### 🎮 Mini-Game (35 unik berdasarkan gameplay)

Setiap game memberikan EXP ke RPG engine. Game dengan outcome menang/kalah mengupdate W/L/D dan streak.

| Game | Command | Poin | EXP | Win/Loss |
|---|---|---|---|---|
| Quiz | `.quiz start` | +3 | +3 | — |
| Tebak Angka | `.tebakangka` | +3 | +3 | — |
| Tebak Kata | `.tebakkata` | +2 | +2 | — |
| Math | `.math` | +3 | +3 | — |
| Siapa Aku | `.siapaaku` | +4 | +4 | — |
| Cak Lontong | `.caklontong` | +5 | +5 | — |
| Teka-teki | `.tekateki` | +3 | +3 | — |
| Family 100 | `.family100` | +5 | +5 | — |
| Hangman | `.hangman` | +5 | +5 | — |
| Tebak Gambar | `.tebakgambar` | +4 | +4 | — |
| Tebak Bendera | `.tebakbendera` | +4 | +4 | — |
| Tebak Hewan | `.tebakhewan` | +3 | +3 | — |
| Tebak Anime | `.tebakanime` | +4 | +4 | — |
| Tebak Karakter | `.tebakchara` | +4 | +4 | — |
| Tebak Logo | `.tebaklogo` | +4 | +4 | — |
| Tebak Emoji | `.tebakemoji` | +3 | +3 | — |
| Tebak Negara | `.tebaknegara` | +4 | +4 | — |
| Tebak Film | `.tebakfilm` | +4 | +4 | — |
| Tebak Lagu | `.tebaklagu` | +4 | +4 | — |
| Tebak Lirik | `.tebaklirik` | +4 | +4 | — |
| Tebak Kalimat | `.tebakkalimat` | +3 | +3 | — |
| Tebak Kimia | `.tebakkimia` | +4 | +4 | — |
| Tebak Bom | `.tebakbom` | +5 | +5 | — |
| Sambung Kata | `.skata` | — | — | — |
| Cak Dua | `.cakadual` | +1 | +1 | — |
| Tic-Tac-Toe | `.tictactoe` | +3 | +3 | Win/Loss |
| Connect 4 | `.connect4` | +5 | +5 | Win/Loss |
| Suit vs Bot | `.suit` | +2 | +2 | Win/Loss |
| Suit PvP | `.suitpvp @user` | +3 | +3 | Win/Loss |
| Casino | `.casino` | +3 | +3 | Win/Loss |
| Slot | `.slot` | +2~+20 | +2~+20 | Win/Loss |
| Dadu | `.dadu` | +2 | +2 | Win/Loss |
| Roulette | `.roulette` | +2~+10 | +2~+10 | Win/Loss |
| TOD | `.tod` | — | — | — |
| Werewolf | `.ww` | — | — | Win/Loss |

**Achievement**: firstWin, streak3, streak5, streak10, wins10, wins50 — otomatis terbuka saat mencapai milestone.