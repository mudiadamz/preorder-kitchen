// The kitchen a first visitor sees: every number an example, marked so until she changes it.
import { dateOfDay, dayOf } from './dates.js';
import { newOrder } from './orders.js';
import { SAFE } from './planner.js';

const everyDay = { open: true, start: 480, end: 1020, breakStart: 720, breakEnd: 780, away: [] };

export const exampleSettings = () => ({
  shopName: '',
  payText: '',
  people: 1,
  prepareBefore: 60,
  tidyMinutes: 30,
  swapMinutes: 5,
  usualPickMinute: 960,
  week: Array.from({ length: 7 }, () => ({ ...everyDay })),
  days: {},
  isExample: true,
});

export const exampleTools = () => [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 2, count: 1 }];

/** What a menu starts from when only its three numbers are known. */
/** 40 letters each, as long as a name can be: for a full kitchen (?fill=full). */
export const longNames = (count) => Array.from({ length: count }, (_, index) => {
  const kinds = ['Nastar Keranjang', 'Kastengel Edam', 'Sagu Keju Renyah', 'Bolu Pandan Santan', 'Pastel Abon Mini'];
  return `${kinds[index % kinds.length]} Toples Besar Spesial Lebaran`.slice(0, 37).trimEnd().padEnd(37, 'a') + ` ${String(index + 1).padStart(2, '0')}`;
});

export const plainMenu = {
  kind: 'menu',
  shortNames: [],
  unit: 'toples',
  price: 0,
  toolId: 'oven',
  trays: 1,
  units: 1,
  prepPerTray: 25,
  chill: 0,
  bake: 30,
  cool: 60,
  finishPerUnit: 5,
  earliestDaysBefore: 1,
  doughWait: 120,
  hidden: false,
  isExample: false,
  variantLabel: '',
  variants: [],
};

const menu = (id, name, fields) => ({ ...plainMenu, id, name, isExample: true, ...fields });

export const exampleMenus = () => [
  menu('nastar', 'Nastar', { price: 75000, prepPerTray: 25, bake: 35, earliestDaysBefore: 7 }),
  menu('kastengel', 'Kastengel', { shortNames: ['kast'], price: 80000, prepPerTray: 15, bake: 30, earliestDaysBefore: 7 }),
  menu('putri-salju', 'Putri salju', { shortNames: ['putsal'], price: 70000, prepPerTray: 20, bake: 25, earliestDaysBefore: 7 }),
  menu('brownies', 'Brownies', { unit: 'loyang', price: 50000, prepPerTray: 15, bake: 40, cool: 90, finishPerUnit: 10 }),
  menu('birthday-cake', 'Kue ulang tahun', { shortNames: ['ultah'], unit: 'kue', price: 250000, prepPerTray: 30, bake: 45, cool: 120, finishPerUnit: 90, variantLabel: 'Ukuran', variants: [
    { id: '20-cm', name: '20 cm', shortNames: [], price: 0, factor: 1 },
    { id: '16-cm', name: '16 cm', shortNames: [], price: 175000, factor: 0.5, finishPerUnit: 60 },
  ] }),
  menu('risol', 'Risol frozen', { shortNames: ['risol'], unit: 'pcs', price: 4000, toolId: null, units: 10, prepPerTray: 40, bake: 0, cool: 0, finishPerUnit: 1, earliestDaysBefore: 30 }),
  {
    id: 'hampers',
    kind: 'package',
    name: 'Hampers isi 2',
    shortNames: ['hampers'],
    unit: 'paket',
    price: 160000,
    finishPerUnit: 10,
    earliestDaysBefore: 7,
    hidden: false,
    isExample: true,
    parts: [
      { id: 'nastar', menuId: 'nastar', units: 1 },
      { id: 'kastengel', menuId: 'kastengel', units: 1 },
    ],
  },
];

export const exampleKitchen = () => ({ settings: exampleSettings(), tools: exampleTools(), menus: exampleMenus() });

/** Three orders to try the app with; they fit the example kitchen. Only of menus that are still there. */
export function exampleOrders(menus, now, no = 1) {
  const today = dayOf(now);
  const wanted = [
    ['example-rina', 'Rina', 'nastar', 12, 2, 960],
    ['example-dewi', 'Dewi', 'brownies', 4, 3, 720],
    ['example-sari', 'Bu Sari', 'hampers', 3, 4, 600],
  ];
  return wanted.flatMap(([id, buyer, menuId, units, ahead, pickMinute]) => {
    const menu = menus.find((one) => one.id === menuId);
    if (!menu) return [];
    const items = [{ id: 'item', menuId, menuName: menu.name, units, price: menu.price, note: '' }];
    return [newOrder({ id, buyer, items, pickDate: dateOfDay(today + ahead), pickMinute, slack: SAFE, createdAt: now, isExample: true })];
  }).map((order, index) => ({ ...order, no: no + index }));
}

export const exampleQuestion = { menuId: 'nastar', units: 12, daysAhead: 2 };
export const biggerQuestion = { menuId: 'nastar', units: 40 };

/** What the shopping cases of the plan are counted with: one dough of Nastar gives 4 jars. */
export const caseIngredients = () => [
  { id: 'flour', name: 'Tepung terigu', base: 'g', packSize: 1000, packPrice: 13000, stock: 300 },
  { id: 'margarine', name: 'Margarin', base: 'g', packSize: 200, packPrice: 9000, stock: 0 },
  { id: 'sugar', name: 'Gula halus', base: 'g', packSize: 250, packPrice: 8000, stock: 0 },
  { id: 'jam', name: 'Selai nanas', base: 'g', packSize: 1000, packPrice: 45000, stock: 0 },
  { id: 'eggs', name: 'Telur', base: 'piece', packSize: 1, packPrice: 2500, stock: 5 },
  { id: 'jars', name: 'Toples', base: 'piece', packSize: 1, packPrice: 4000, stock: 0 },
];
const line = (ingredientId, qty) => ({ ingredientId, qty });
export const nastarRecipe = () => ({
  recipe: { makes: 4, half: false, doughKeeps: true, items: [line('flour', 500), line('margarine', 250), line('sugar', 100), line('jam', 500), line('eggs', 4)] },
  perUnit: [line('jars', 1)],
});
