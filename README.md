# Dapur PO

**Sebelum bilang "bisa" ke pembeli, cek dulu ordernya muat nggak di dapurmu, belanja apa, dan mulai bikin jam berapa.**

<p align="center">
  <a href="https://dapur.admuiux.com"><img src="docs/demo.gif" width="360" alt="Ilustrasi: pembeli minta 40 toples nastar buat Rabu, Dapur PO menjawab NGGAK MUAT dan menawarkan 27 toples atau hari Jumat. Balasannya tinggal ditempel, pembeli pilih Jumat, lalu keluar daftar belanja dan jadwal bikinnya"></a>
</p>

<h3 align="center"><a href="https://dapur.admuiux.com">Coba di HP-mu, gratis</a></h3>

<p align="center">Jalan di browser HP, nggak perlu daftar. Udah pernah dibuka sekali, tanpa internet pun bisa.</p>

<p align="center">Dipimpin <a href="https://mudiadamz.github.io/speaking/">Adam Mudianto</a>, developer lead.</p>

## Pernah begini?

Pembeli nanya, "Kak, Rabu bisa 40 toples?" Kamu jawab bisa. Malam sebelumnya baru ketahuan nggak keburu.

Dapur PO buat yang jualan makanan sistem PO dari rumah: kue kering, brownies, kue ulang tahun, hampers, frozen food. Kamu isi ovennya muat berapa loyang, jam kerjamu, dan lama bikinnya. Habis itu, tiap ada yang nanya, cek dulu baru balas.

## Yang kamu dapat

- **Muat nggak?** Jawabannya MUAT, MEPET, atau NGGAK MUAT. Kalau muat, ada jam paling lambat mulai bikinnya. Order lain yang udah kamu terima ikut dihitung.
- **Kalau nggak muat, yang masih bisa apa.** Jumlah yang lebih kecil, tanggal lain, atau lembur sampai jam berapa. Balasan ke pembeli tinggal disalin.
- **Tempel chat, jadi order.** Satu pembeli atau daftar banyak orang sekaligus. Hasil bacanya kamu cek dulu sebelum disimpan.
- **Rekap per tanggal.** Total tiap menu, siapa yang belum DP, dan tanggal mana yang udah padat.
- **Jadwal bikin per jam.** Dicentang sambil jalan. Kalau telat, sisanya disusun ulang.
- **Daftar belanja per bungkus.** Dihitung dari resepmu, dikurangi stok yang masih ada.
- **DP sampai lunas.** Teks tagihannya siap dikirim ke WA.
- **Datanya punyamu.** Bisa disimpan jadi file cadangan, atau dibuka di Excel dan Google Sheets.

## Yang sering ditanya

**Hitungannya pasti bener?** Nggak dijamin. Hitungannya ikut angka yang kamu isi, jadi ganti angka contohnya sama angka dapurmu. MUAT artinya masih keburu walau semua kerjaan molor 15%.

**Apa yang nggak dihitung?** Tempat di kulkas, mixer, kompor, meja, waktu belanja, dan waktu ngantar. Dua menu dipanggang bareng juga nggak dihitung, tiap menu dapat giliran sendiri.

**Harus isi resep dulu?** Nggak. Resep dipakai buat daftar belanja dan stok. Tanpa resep, muat nggaknya tetap bisa dihitung.

**Orderku kesimpen di mana?** Di HP-mu aja. Nggak ada yang dikirim, kecuali kamu sendiri yang ngirim, misalnya lewat WA. Kalau HP hilang atau data browsernya dihapus, ordernya ikut hilang, jadi simpan file cadangannya di tempat lain juga.

---

## Buat developer

Halaman statis dari ES modules biasa. Tanpa framework, bundler, atau dependency.

```sh
python -m http.server 8000
npm test
```

| Perintah | Hasilnya |
|---|---|
| `npm test` | Semua test, cukup dengan Node.js |
| `npm run site` | Folder `site/` yang siap online, plus daftar file yang disimpan service worker |
| `npm run demo` | `docs/demo.json`, isi GIF di atas yang diambil dari jawaban app. Digambar oleh `scripts/demo.py` (butuh Pillow, font Windows) |

Di localhost, jam dan datanya bisa diatur dari alamat: `?now=2026-12-28T08:00&fill=example`. `fill` bisa `empty`, `example`, `case-a`, `choices`, atau `full`, dan `&run=1` membuat jamnya jalan terus. Mode offline dicoba dari `site/` dengan `?offline=1`.

| File | Isi |
|---|---|
| `src/planner.js` | Menyusun kerjaan mundur dari jam ambil, sesuai orang, alat, dan jam kerja |
| `src/plan-checker.js` | Memeriksa jadwal tanpa tahu cara planner menyusunnya. Test memakainya di banyak dapur karangan |
| `src/answer.js`, `src/advice.js` | Dari jadwal ke jawaban, alasannya, dan yang masih bisa |
| `src/planner-worker.js` | Menjalankan hitungannya di luar main thread |
| `src/progress.js` | Jadwal di samping order: yang udah dikerjakan tetap, yang bentrok ketahuan punya siapa |
| `src/reading.js`, `src/reading-list.js`, `src/paste.js` | Dari chat ke order: yang kebaca, yang kurang, dan yang udah ada |
| `src/shopping.js`, `src/stock.js` | Adonan, bungkus yang dibeli, dan stok yang ikut jadwal |
| `src/backup.js`, `src/migrations.js` | File cadangan, dan data dari versi lama |
| `src/words.js`, `src/texts.js` | Kata di layar, dan teks buat pembeli |
| `service-worker.js`, `src/offline.js` | Buka tanpa internet, tiap versi dengan filenya sendiri |

## Pembuatnya

Dibuat oleh [Adam Mudianto](https://mudiadamz.github.io/speaking/), developer lead. Membuat software sejak 2015. Mau nanya sesuatu? Sapa aja di [Threads @adm.uiux](https://www.threads.com/@adm.uiux).

Lisensi [MIT](LICENSE).
