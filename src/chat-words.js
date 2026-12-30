// The words buyers use in a chat, for reading only: none of them is shown on screen. Lists, no logic.

const words = (text) => new Set(text.trim().split(/\s+/));

export const weekdays = [
  ['senin', 'sen'],
  ['selasa', 'sel'],
  ['rabu', 'rebo', 'rab'],
  ['kamis', 'kam'],
  ["jum'at", 'jum’at', 'jumat', 'jumaat', 'jum'],
  ['sabtu', 'saptu', 'sab'],
  ['minggu', 'ahad', 'min'],
];

export const monthNames = [
  ['januari', 'jan'],
  ['februari', 'pebruari', 'feb'],
  ['maret', 'mar'],
  ['april', 'apr'],
  ['mei'],
  ['juni', 'jun'],
  ['juli', 'jul'],
  ['agustus', 'agst', 'agu', 'ags', 'agt'],
  ['september', 'sept', 'sep'],
  ['oktober', 'okt'],
  ['november', 'nopember', 'nov'],
  ['desember', 'des'],
];

/** From which to which hour a part of the day lasts, and the time to start from when only the part is said. */
export const partsOfDay = {
  pagi: { from: 5, to: 11, usual: 9 },
  siang: { from: 11, to: 15, usual: 12 },
  sore: { from: 15, to: 18, usual: 16 },
  malam: { from: 18, to: 24, usual: 19 },
};

/** Pieces of the patterns in chat-when.js and reading.js. */
export const patterns = {
  part: 'pagi|siang|sore|mal[ae]m',
  hourWord: 'jam|jm|pukul|pkl',
  half: 'setengah|stgh|stengah',
  until: 'sampai|sampe|sd|s/d',
  zone: 'wib|wita|wit',
  today: 'hari ini|hr ini',
  tomorrow: 'besok|bsk|besuk',
  dayAfter: 'lusa',
  later: 'nanti|ntar|nnti',
  thisOne: 'ini',
  nextOne: 'depan',
  fromNow: 'lagi',
  day: 'hari',
  dayCount: 'hari|minggu|bulan',
  week: 'minggu',
  dateWord: 'tgl|tanggal',
  pickUp: '(?:di)?(?:ambil|jemput|antar|anter|kirim)(?:nya|in|kan)?|pengambilan|penjemputan|pengantaran|pengiriman|pick ?up',
  timeWord: 'waktu',
  buyingFor: 'buat|untuk|utk|bwt',
  correction: 'eh|jadi|jadinya|ralat|ganti|diganti|maksudnya|revisi',
  linking: 'hari|tgl|tanggal|pas|di|ke|pada|sebelum|sblm|maks|paling lambat',
  thousands: 'rb|ribu|ribuan',
  millions: 'jt|juta',
  dozen: 'lusin|lsn',
  street: 'jl|jln|jalan|gg|gang|perum|perumahan|komplek|kompleks|blok|rt',
  addressWord: 'alamat|alamatnya|almt',
};

export const digits = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9 };
export const wholeNumbers = { sepuluh: 10, sebelas: 11 };
export const teen = 'belas';
export const tens = 'puluh';
export const hundreds = { seratus: 100 };
export const halfWords = words('setengah stgh stengah');
export const bundles = { lusin: 12, lsn: 12, kodi: 20 };
/** "setoples", "selusin": one of it. */
export const oneOf = 'se';

export const units = words(`toples tples tpls topls box boks bok dus kotak loyang lyg pcs pc biji bj buah bh bungkus bks pack pak pck paket pkt
  porsi cup mika potong ptg pouch kaleng jar set`);

/** "2x nastar", "nastar x2" */
export const times = words('x kali');
/** A number after one of these is a size or an age, never how many. */
export const describesNumber = words('isi ukuran uk size diameter umur usia angka nomor nomer no level tingkat susun batch kloter gelombang sesi ke rt rw blok seharga harga @');
/** Counted, but not food: "buat 10 orang". */
export const notFood = words('orang org hari minggu bulan tahun thn menit jam anak tamu kali rumah meja lilin');

export const grams = { g: 1, gr: 1, grm: 1, gram: 1, gm: 1, kg: 1000, kilo: 1000 };
export const otherSizes = words('ml cc l liter ltr cm mm oz inch');

/** Between two things that are ordered. */
export const joins = words('sama sm dan dn plus dgn dengan terus trus tambah tambahin nambah lalu serta');
export const adds = words('tambah tambahin nambah lagi lg plus');
/** Beside what was there: "eh kastengel 2 juga". */
export const also = words('juga jg sekalian');
export const replaces = words('jadi jadinya ganti diganti ubah diubah ralat eh revisi');
/** "eh 4 aja kak" */
export const justThat = words('aja saja aj');
export const sorry = words('maaf maap sori sorry');
/** "kastengelnya nggak jadi", "nggak usah kastengel" */
export const nots = words('nggak ngga ga gak gk enggak tidak tdk jangan jgn');
/** "3, bukan 2", "bukan kastengel" */
export const notThis = 'bukan';
export const goesOn = words('jadi usah pake');
export const callsOff = words('batal batalin cancel hapus skip');
export const each = words('masing masing-masing');

export const greetings = words('halo hallo hai hay hi hello assalamualaikum aslm permisi punten pagi siang sore malam malem selamat met');
/** Forms of address; the ones that stay with a name are what a seller calls a buyer herself. */
export const keptTitles = words('bu ibu pak bapak bpk mbak mba mbk mas bang bng bunda om tante teh ci ce koh uni uda');
export const droppedTitles = words('kak kakak ka kk sis gan min mimin admin bun bos');
export const orderVerbs = words('mau mo pesan pesen psn order beli minta mnta pengen pengin pingin ingin');
export const nameMarks = words('an nama namanya pemesan penerima');
/** Only before a name with a capital: "ini Rina", but "ini yang besar". */
export const softNameMarks = words('saya sy aku ak gue gw ini dari dr dengan dgn');

export const deliver = words('antar anter diantar dianter anterin antarin kirim dikirim kirimin gosend gojek grab grabsend ojol pengantaran pengiriman');
export const collect = words('ambil diambil ambilnya diambilnya jemput dijemput pengambilan penjemputan pickup pick');

/** Says nothing that has to be written down. */
export const filler = words(`ya yah yaa iya nya deh dah aja saja aj sih nih ini itu dulu juga jg lagi lg sekalian semua semuanya dong donk
  tolong tlg bisa bs boleh bole kah ok oke okay sip siap makasih mksh makasi trims thanks thx tq terima terimakasih kasih please pls
  buat untuk utk bwt di ke pada pas nanti ntar yang yg kue jadi mohon atas list daftar po orderan pesanan pesenan pesananku totalnya
  total jumlah seharga harga harganya rp wkwk hehe hihi kalau kalo klo udah udh sudah sdh wr wb waalaikumsalam an nama namanya pemesan penerima
  saya sy aku ak gue gw kami kita tanggal tgl jam hari dari dr sebanyak sejumlah adalah nambah tambah ada masih msh kan kok nerima ready stok
  sebelum sblm paling lambat maks sekitar kira-kira rencana rencananya mungkin berikut p eh ralat tapi tp maksudnya wa hp nohp telp telepon nomor nomer no
  pukul pkl jm waktu mulai open opo opre preorder pre up`);
/** Filler that belongs to what comes after it: "yang kemarin", "masih panas". */
export const keepsNext = words('yang yg masih msh');

/** Never a name, though nothing else is known about them. */
export const notNames = words(`kemarin kmrn biasa biasanya seperti kayak kaya manis asin gurih gosong renyah besar kecil gede sedang keju coklat cokelat
  polos kacang almond original ori mix campur frozen matang mentah jangan jgn nggak ngga ga gak gk enggak tidak tdk tanpa pakai pake pakek
  dp lunas transfer tf ditransfer bayar dibayar cash qris bca bri bni mandiri dana ovo gopay ongkir alamat rumah kantor sekolah acara
  arisan lebaran natal ulang tahun ultah hadiah hampers warna tulisan pita kartu ucapan plastik berapa brp kapan gimana dimana apa apakah masih
  banyak sedikit dikit lebih kurang tamu orang anak besok lusa minggu bulan abis habis sesudah setelah maghrib magrib ashar asar dzuhur isya subuh
  aman halal enak suka banget bgt cepat cepet batal batalin cancel hapus skip ganti ubah lama baru kabarin kabari info infoin maaf sori sorry tanya nanya bukan sisa sisanya cod tulisannya panggang kukus isi ukuran suami istri
  pedas pedes topping toping varian rasa premium jumbo titip titipin titipkan dititip satpam sendiri belum blm via lewat promo batch kloter gelombang sesi jualan`);
