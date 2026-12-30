// What the page "Tentang" may say: only what the planner does with her kitchen, in the planner's own numbers. Pure.
import { isPackage } from './packages.js';
import { SAFE } from './planner.js';

/**
 * room: percent that work may run over in a MUAT; swap: minutes of trays in and out; tools: the kinds she has;
 * examples: how many menus on show still have the numbers of an example.
 */
export function aboutFacts({ settings, tools, menus }) {
  return {
    room: Math.round((SAFE - 1) * 100),
    swap: settings.swapMinutes,
    tools: ['oven', 'steamer'].filter((kind) => tools.some((tool) => tool.kind === kind)),
    examples: menus.filter((menu) => menu.isExample && !menu.hidden && !isPackage(menu)).length,
  };
}
