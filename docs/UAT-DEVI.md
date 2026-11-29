# UAT Checklist untuk Devi — Moonveil Bot

## Persiapan
1. Pastikan bot online di PM2 (`.ping` di grup → jawab "Pong")
2. Grup aktif dengan Devi sebagai member/admin

## Registrasi & RPG Dasar
- [ ] `.rpgdaftar` → "dibuat" + profil baru
- [ ] `.profile` → tampil level 1, 100 MC, 100 HP, 100 stamina
- [ ] `.rpgleaderboard` → tampil peringkat pemain

## Gathering (Devi request utama)
- [ ] `.nebang` → dapat kayu, EXP naik, stamina turun, cooldown aktif
- [ ] `.mulung` → dapat sampah, EXP naik, stamina turun
- [ ] `.mining` → dapat batu/coal/emas/permata (RNG)
- [ ] `.mancing` → dapat ikan/lobster/gurita
- [ ] `.berburu` → dapat daging/kulit
- [ ] `.adventure` → dapat MC/EXP, win/loss tercatat
- [ ] `.dungeon` → lawan monster, win/loss/streak update

## Ekonomi (Devi request utama)
- [ ] `.jual kayu 5` → MC bertambah, inventory berkurang
- [ ] `.beli potion 1` → MC berkurang, inventory bertambah
- [ ] `.bank simpan 50` → dompet berkurang, bank bertambah
- [ ] `.bank tarik 25` → bank berkurang, dompet bertambah
- [ ] `.transfer @user 10` → dompet berkurang, penerima bertambah
- [ ] Coba `.transfer @user 9999` → "gak cukup" (ditolak)
- [ ] Coba `.jual kayu -1` → "angka bulat" (ditolak)

## Jual Sampah (Mulung → Jual)
Alur lengkap: kumpul sampah dulu lewat mulung, lalu jual hasilnya ke toko.
- [ ] `.mulung` → dapat sampah (atau besi/plastik), EXP naik, inventory bertambah
- [ ] `.inventory` → sampah muncul di daftar dengan qty benar
- [ ] `.jual sampah 3` → MC bertambah (harga jual 10 MC/pcs), inventory sampah berkurang
- [ ] Coba `.jual sampah 999` saat qty < 999 → "gak punya" (ditolak)
- [ ] Coba `.jual sampah 0` → ditolak (angka bulat positif)
- [ ] Jual semua sampah lalu cek `.profile` → saldo MC naik sesuai qty × 10

## Job & Skill
- [ ] `.job` → daftar profesi
- [ ] `.job pilih penebang` → jadi penebang
- [ ] `.kerja` → EXP + MC, cooldown aktif
- [ ] `.job pilih doc` → jadi dokter

## Dokter (Devi request utama)
- [ ] `.heal @pasien` → HP pasien naik, dokter dapat MC + EXP
- [ ] Coba `.heal @pasien` saat HP penuh → "udah penuh"
- [ ] Coba `.heal @pasien` saat cooldown → "tunggu"

## Consent Dokter (Healconsent)
Persetujuan pasien sebelum dokter boleh merawat — mirip mekanik stealoptin, pasien harus opt-in dulu.
- [ ] `.healconsent on` → pasien opt-in, status consent aktif
- [ ] Sebagai dokter (job doc): `.heal @user` → HP pasien naik, dokter +MC +EXP (diizinkan karena consent on)
- [ ] Pasien lain: `.healconsent off` → consent dimatikan
- [ ] Dokter `.heal @user_no_consent` → "belum consent" (ditolak, gak boleh merawat tanpa opt-in)
- [ ] `.healconsent on` lagi lalu `.heal @user` → berhasil kembali
- [ ] Cek `.healconsent status` (atau `.profile`) → status consent tampil on/off

## Maling Opt-in (Devi request utama)
- [ ] `.stealoptin on` → opt-in aktif
- [ ] `.maling @target_optin` → curi MC, cooldown aktif
- [ ] `.maling @target_no_optin` → "belum opt-in" (ditolak)
- [ ] `.stealoptin off` → opt-in dimatikan
- [ ] `.maling @target_off` → "belum opt-in" (ditolak)

## Guild & Marketplace
- [ ] `.guild create TestGuild` → guild dibuat (butuh level 5)
- [ ] `.guild join TestGuild` → member bertambah
- [ ] `.guild info` → info guild
- [ ] `.guild leave` → keluar
- [ ] `.marketplace sell kayu 5 50` → listing dibuat
- [ ] `.marketplace list` → lihat listing
- [ ] `.marketplace buy <id>` → beli dari pemain lain

## Crafting & Equipment
- [ ] `.craft` → daftar resep
- [ ] `.craft <id>` → item dibuat, EXP naik
- [ ] `.equip <item> <slot>` → equipment terpasang
- [ ] `.useitem potion` → HP naik

## Pet & Peliharaan
Peliharaan butuh makan khusus: kucing makan ikan, anjing makan daging. Kasih makan ngasih EXP ke pemain.
- [ ] `.toko` → beli peliharaan (kucing/anjing)
- [ ] `.pet` → tampil jenis peliharaan + instruksi `.pet feed`
- [ ] Pastikan punya makanan: `.mancing` (dapat ikan) atau `.berburu` (dapat daging)
- [ ] `.pet feed` → peliharaan dikasih makan, makanan berkurang 1, EXP naik (+5 kucing / +8 anjing)
- [ ] Coba `.pet feed` tanpa makanan di inventory → "butuh ikan/daging" (ditolak)
- [ ] Coba `.pet feed` tanpa peliharaan → "gak punya peliharaan" (ditolak)
- [ ] Feed sampai EXP cukup → level up notification muncul

## Quest & Daily
- [ ] `.quest` → daftar quest
- [ ] `.quest claim <id>` → klaim reward
- [ ] `.dailyrpg` → daily reward

## Mini-Game (35 game)
- [ ] `.quiz` → soal muncul, jawab benar → EXP naik
- [ ] `.tebakangka` → tebak 1-100
- [ ] `.suit batu` → vs bot, win/loss tercatat
- [ ] `.tictactoe @user` → PvP, win/loss tercatat
- [ ] `.slot` → gambling, win/loss tercatat
- [ ] `.ww` → werewolf (min 2 pemain)
- [ ] `.skata` → sambung kata

## Level-up & Achievement
- [ ] Main game sampai EXP cukup → level up, maxHp +20, maxStamina +10
- [ ] Win 1x → achievement "firstWin"
- [ ] Win 3x berturut → achievement "streak3"

## Restart & Persistence Test
Verifikasi data pemain bertahan setelah bot di-restart (data disimpan ke rpg-user.json tiap aksi).
- [ ] Catat EXP & level sekarang via `.profile` (mis. EXP 45, level 1)
- [ ] Main game sampai dapat EXP (mis. `.quiz` jawab benar)
- [ ] Catat EXP baru via `.profile` (mis. EXP naik jadi 55)
- [ ] Restart bot: `pm2 restart bot-wangsaf` (atau nama proses PM2 yang dipakai)
- [ ] Tunggu bot online lagi → `.ping` → "Pong"
- [ ] `.profile` → EXP & level SAMA PERSIS dengan sebelum restart (tidak reset ke 0)
- [ ] Cek inventory & MC juga konsisten (tidak hilang/berubah)
- [ ] Coba aksi baru (`.nebang`) → jalan normal, data lanjut dari state tersimpan

## Anti-Farming Test (Passive EXP = 0)
Verifikasi bahwa chat biasa (non-command) gak ngasih EXP RPG — cuma poin chat. Cegah farming EXP dengan spam chat.
- [ ] Catat EXP awal via `.profile` (mis. EXP 55)
- [ ] Catat poin chat awal via `.points` (mis. 12 poin)
- [ ] Kirim 10 pesan biasa (non-command, teks biasa bukan `.xxx`) di grup
- [ ] `.points` → poin naik +10 (mis. jadi 22 poin)
- [ ] `.profile` → EXP TETAP 55 (gak naik sama sekali — passive EXP = 0)
- [ ] Konfirmasi: MC & level juga gak berubah dari spam chat
- [ ] Bandingkan: jawab `.quiz` benar 1x → EXP naik (hanya aksi game yang ngasih EXP)

## Reward Ganda Test (Duplikat Jawaban)
Verifikasi jawaban quiz yang dikirim/diterima dobel (duplicate delivery) gak ngasih EXP dua kali.
- [ ] Catat EXP awal via `.profile`
- [ ] `.quiz` → soal muncul, catat jawaban benarnya
- [ ] Kirim jawaban benar → "Benar! 🎉" + EXP naik sekali
- [ ] Kirim jawaban yang sama lagi (duplicate/dobel) → gak ada reward kedua (sesi udah ditutup)
- [ ] `.profile` → EXP naik tepat 1x poin quiz (bukan 2x)
- [ ] Ulang: kirim jawaban benar 3x berurutan di pesan dobel → EXP cuma +1x poin quiz

## Konflik Sesi Test (Game Bertabrakan)
Verifikasi cuma 1 game aktif per chat — mulai game baru otomatis tutup game lama.
- [ ] `.quiz` → soal quiz muncul di grup
- [ ] Tanpa jawab quiz, langsung `.tebakkata` → soal tebakkata muncul
- [ ] Coba jawab jawaban quiz lama → gak ada respon (sesi quiz udah ditimpa/ditutup)
- [ ] Jawab tebakkata dengan benar → "Benar!" + poin (game terbaru aktif)
- [ ] Konfirmasi: jawaban quiz lama gak dapet reward (sesi udah gak aktif)
- [ ] Ulang terbalik: `.tebakkata` dulu lalu `.quiz` → cuma quiz yang aktif, tebakkata diabaikan

## Poin & Leaderboard
- [ ] `.points` → poin chat terpisah dari RPG EXP
- [ ] `.points top` → leaderboard poin grup
- [ ] `.count` → jumlah pesan sendiri
- [ ] `.count top` → peringkat pesan grup

## Screenshot yang Dibutuhkan
- [ ] `.menu` di grup
- [ ] `.rpgdaftar` + `.profile`
- [ ] `.nebang` result
- [ ] `.jual kayu` result
- [ ] `.mulung` lalu `.jual sampah` result
- [ ] `.heal @user` sebagai dokter
- [ ] `.healconsent on` + `.heal @user` result
- [ ] `.pet feed` result
- [ ] `.maling @optin` result
- [ ] `.guild info`
- [ ] `.quiz` + jawab benar + EXP naik
- [ ] Level up notification
- [ ] Achievement unlock notification
- [ ] Restart bot + `.profile` sebelum/sesudah (persistence)
- [ ] Anti-farming: 10 chat + `.points` naik + EXP tetap
- [ ] Reward ganda: jawaban dobel, EXP cuma +1x
- [ ] Konflik sesi: quiz lalu tebakkata, cuma latest aktif
