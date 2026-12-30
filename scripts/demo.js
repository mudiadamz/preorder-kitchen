// The story of docs/demo.gif, told by the app itself: a chat, the answer, the reply, what to buy and when to start.
// `npm run demo` writes its words to docs/demo.json, and scripts/demo.py draws them. test/front-page.test.js fails when
// the app would answer anything else by now. Only the two lines of the buyer are made up here.
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { advising } from '../src/advice.js';
import { answer, rearrange } from '../src/answer.js';
import { clockText, dayFromDate, longDate, momentOf, shortDate } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { rupiah } from '../src/money.js';
import { newOrder } from '../src/orders.js';
import { SAFE } from '../src/planner.js';
import { planRecord, stateFor } from '../src/progress.js';
import { promise, reasonText } from '../src/screens/answer-lines.js';
import { dayText } from '../src/screens/schedule-share.js';
import { buyText, whyText } from '../src/screens/shopping.js';
import { shoppingOf } from '../src/shopping.js';
import { scheduleDays } from '../src/tasks.js';
import { replyFor } from '../src/texts.js';
import { amountText, fit, shopping } from '../src/words.js';

const NOW = momentOf('2026-12-28', 480);
const PICKUP = { pickDate: '2026-12-30', pickMinute: 960 };
const ASKED = 40;

export function demoStory() {
  const data = { ...filled('case-a', NOW), orders: [], plan: null };
  const app = { data, clock: { now: () => NOW } };
  const nastar = data.menus.find(({ id }) => id === 'nastar');
  const amountOf = (units = ASKED) => amountText(units, nastar.unit, nastar.name);
  const orderOn = (pickDate) => newOrder({
    id: `demo-${pickDate}`, no: 1, buyer: 'Rina', ...PICKUP, pickDate, slack: SAFE, createdAt: NOW,
    items: [{ id: 'item', menuId: nastar.id, menuName: nastar.name, units: ASKED, price: nastar.price, note: '' }],
  });
  const ask = (order) => answer(openKitchen(data), stateFor(data, NOW), order);

  const wanted = orderOn(PICKUP.pickDate);
  const refused = ask(wanted);
  const suggestions = [...advising(openKitchen(data), stateFor(data, NOW), wanted)].filter(Boolean);
  const date = shortDate(dayFromDate(PICKUP.pickDate));
  const offered = {
    amount: ({ units }) => fit.fewer(`${units} ${nastar.unit}`, date),
    date: ({ pickDate }) => fit.later(`${ASKED} ${nastar.unit}`, shortDate(dayFromDate(pickDate))),
  };
  const agreed = orderOn(suggestions.find(({ kind }) => kind === 'date').pickDate); // the later day leaves time to shop first
  const accepted = ask(agreed);
  const newDay = dayFromDate(agreed.pickDate);

  data.orders = [agreed];
  let loads = 0;
  data.plan = planRecord(data, rearrange(openKitchen(data), stateFor(data, NOW)).plan.loads, NOW, () => `load-${++loads}`);
  const list = shoppingOf(data, NOW);
  const first = scheduleDays(data, NOW).find(({ rows }) => rows.length);

  return {
    question: `Kak, nastar ${ASKED} toples buat Rabu jam 4 sore bisa?`,
    asked: [nastar.name, `${ASKED} ${nastar.unit}`, `${date}, ${clockText(PICKUP.pickMinute)}`],
    refusal: {
      verdict: fit.verdict[refused.say],
      why: reasonText(app, wanted, refused),
      title: fit.stillPossible,
      offers: suggestions.filter(({ kind }) => offered[kind]).map((one) => ({ text: offered[one.kind](one), say: fit.say[one.say] })),
    },
    reply: replyFor({ say: refused.say, what: amountOf(), ...PICKUP, suggestions, amountOf }),
    agreed: `Oke Kak, buat ${longDate(newDay).split(' ')[0]} aja ya`,
    acceptance: { verdict: fit.verdict[accepted.say], order: `${amountOf()}, ${shortDate(newDay)}`, why: promise(app, agreed, accepted) },
    shopping: {
      until: `${shopping.until} ${shortDate(list.until)}`,
      lines: list.items.map((item) => ({ name: item.ingredient.name, buy: buyText(item).onScreen, why: whyText(item) })),
      cost: shopping.cost(rupiah(list.cost)),
    },
    schedule: dayText(data, first, NOW).split('\n'),
  };
}

export const written = (story) => `${JSON.stringify(story, null, 2)}\n`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = fileURLToPath(new URL('../docs/demo.json', import.meta.url));
  writeFileSync(file, written(demoStory()));
  console.log('docs/demo.json is written, now: python scripts/demo.py');
}
