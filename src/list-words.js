// The words around a list of orders, for reading only: none of them is shown on screen. Lists, no logic.

const words = (text) => new Set(text.trim().split(/\s+/));

/** What stands before a name: "Nama: Rina", "a/n Rina". */
export const nameMark = 'atas\\s+nama|a\\s?[./]\\s?n\\.?|nama(?:nya)?(?:\\s+(?:pemesan|pembeli|penerima|lengkap))?|pemesan|pembeli|an';

/** A line that adds up the list, and belongs to nobody in it. */
export const sumLine = '(?:grand\\s+)?total(?:nya|an)?|jumlah(?:nya)?|rekap(?:an)?|subtotal';

export const pickUp = '(?:di|peng)?(?:ambil|jemput|antar|anter|kirim)(?:nya|an|in|kan)?|pick ?up';

/** Also a wallet or a word of thanks, but at the head of a line it is somebody. */
export const alsoNames = words('dana kasih');

/** Before a child's name these are a person: "Mama Putri". */
export const parents = words('mama mamah mami mamih mamak umi ummi umma abi papa papah papi ayah oma opa nenek kakek eyang bude budhe pakde bulik');

/** After a title these are a person: "Bu RT". */
export const offices = words('rt rw');

/** Where somebody lives, so never a part of the name before it: "Dewi Jl. Mawar 5". */
export const streets = words('jl jln jalan gg gang perum perumahan komplek kompleks');

/** How a seller begins when she repeats an order back to the buyer. */
export const repeatsBack = 'siap|bisa|baik|oke?|okay|noted|sip|total(?:nya)?|jadi|dicatat|aku catat|saya catat';

/** Until when she takes orders, which is no day or hour to pick up: "Close PO Selasa", "Order maks jam 8 malam". */
const orders = '(?:p\\.?o|(?:pre[ -]?)?order(?:an)?|pesan(?:an)?|pemesanan|list)';
export const closes = `(?:close?d?|closing|tutup|ditutup|penutupan)(?:\\s+${orders})?|(?:batas|last|terakhir)(?:\\s+akhir)?\\s+${orders}|${orders}\\s+(?:close?d?|closing|di\\s?tutup|tutup|max|maks|maksimal|terakhir|paling lambat|sampai|sampe|s/d|sd)`;

/** How a list is called before its food is: "Open PO Nastar & Kastengel". */
export const opens = `(?:open|ready|list|daftar)?\\s*${orders}|open|opo|list|daftar|ready`;

/** What is said once for the whole list: "semua diambil jam 10". */
export const everybody = 'semua(?:nya)?';

/** Messages that WhatsApp writes itself. */
export const notSaid = [
  '<[^>]*(?:omitted|disertakan|media)[^>]*>',
  '(?:gambar|foto|video|audio|stiker|sticker|image|gif|dokumen|document|kartu kontak|contact card) (?:tidak disertakan|omitted)',
  '(?:pesan ini (?:telah )?dihapus|anda (?:telah )?menghapus pesan ini|kamu (?:telah )?menghapus pesan ini|this message was deleted|you deleted this message)\\.?',
  '(?:panggilan (?:suara|video) tak terjawab|missed (?:voice|video) call).*',
];
export const edited = '<(?:pesan ini diedit|this message was edited)>';
