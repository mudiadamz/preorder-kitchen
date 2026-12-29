# Dapur PO

**Sebelum bilang "bisa" ke pembeli, cek dulu ordernya muat nggak di dapurmu, dan mulai bikinnya kapan.**

<p align="center">
  <a href="https://dapur.admuiux.com"><img src="docs/demo.gif" width="360" alt="Ilustrasi: pembeli minta tambah 30 toples nastar buat Rabu jam 4 sore, Dapur PO menjawab NGGAK MUAT beserta yang masih bisa, lalu balasannya siap dikirim"></a>
</p>

<h3 align="center"><a href="https://dapur.admuiux.com">Coba di HP-mu, gratis</a></h3>

Buat yang jualan makanan sistem PO dari rumah: kue kering, brownies, hampers, frozen food. Isi oven muat berapa loyang,
jam kerja, dan lama bikinnya. Dapur PO menyusun jadwalnya, lalu menjawab MUAT, MEPET, atau NGGAK MUAT, beserta yang
masih bisa: jumlah yang lebih kecil, tanggal lain, atau lembur sampai jam berapa.

Tanpa daftar, tanpa server. Yang kamu isi cuma tersimpan di HP-mu. Sekali dibuka, app-nya jalan juga tanpa internet.

Masih dibangun. Yang sudah jalan: cek satu order, saran kalau nggak muat, "paling cepat kapan", menu sendiri, balasan
siap kirim ke pembeli, dan daftar order per tanggal: totalnya, yang nunggu DP, dan yang bentrok. Order baru dicek
terhadap yang sudah ada dan yang sedang dimasak. Chat pembeli bisa ditempel: dibaca jadi kartu, dibetulkan, lalu
disimpan sekaligus. Kalau nggak muat semua, ketahuan siapa yang muat, urut dari atas.
Semua datanya bisa disimpan jadi satu file cadangan, lalu dipulihkan.

## For developers

Plain ES modules, no bundler and no dependencies. Serve the folder and open it:

```
python -m http.server 8000
npm test
```

On localhost the address can set the clock and the data: `?now=2026-12-28T08:00&fill=empty` (`&run=1` lets it run on;
`fill` is `empty`, `example` or `case-a`).

`npm run site` copies what goes online into `site/` and writes the list of files that the service worker keeps. To try
it without internet, serve `site/` and open it with `?offline=1`: on localhost nothing is kept otherwise.

- `src/planner.js` places every load backwards from the pickup time, for the hands, tools and hours there are
- `src/plan-checker.js` proves a schedule without knowing the planner; the tests run it on 100 made-up kitchens
- `src/answer.js` and `src/advice.js` turn schedules into an answer, a reason and what still works
- `src/progress.js` keeps the schedule beside the orders: begun work stays, a clash stays with the order that caused it
- `src/planner-worker.js` does that off the main thread
- `src/backup.js` makes the backup file, and checks one before it may replace anything
- `src/migrations.js` brings the data of an older app, on the phone or in a backup file, to the shape of this one
- `src/fit-list.js` answers for a whole pasted list: who fits from the top down, who is tight, who has no place
- `src/paste.js` turns what was read in a chat into orders: what is missing, what is there already
- `service-worker.js` opens the app without internet, each version with its own files; `src/offline.js` is the page's side
- the words on screen are in `src/words.js` (titles, tabs and the loading error in `index.html`), every text for a buyer in
  `src/texts.js`
