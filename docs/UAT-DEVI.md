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

## Job & Skill
- [ ] `.job` → daftar profesi
- [ ] `.job pilih penebang` → jadi penebang
- [ ] `.kerja` → EXP + MC, cooldown aktif
- [ ] `.job pilih doc` → jadi dokter

## Dokter (Devi request utama)
- [ ] `.heal @pasien` → HP pasien naik, dokter dapat MC + EXP
- [ ] Coba `.heal @pasien` saat HP penuh → "udah penuh"
- [ ] Coba `.heal @pasien` saat cooldown → "tunggu"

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
- [ ] `.heal @user` sebagai dokter
- [ ] `.maling @optin` result
- [ ] `.guild info`
- [ ] `.quiz` + jawab benar + EXP naik
- [ ] Level up notification
- [ ] Achievement unlock notification
