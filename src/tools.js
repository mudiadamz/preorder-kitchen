// Her ovens and steamers: what one may be called, which menus are made in it, which one may go. Pure.
// Two that are the same are one tool with a count: a menu is planned on one tool, and shares it with its twin.
import { tidyName } from './menus.js';
import { tools as words } from './words.js';

export const MOST_TOOLS = 9; // of the same

const isSame = (one, other) => tidyName(one).toLowerCase() === tidyName(other).toLowerCase();

/** 'empty', 'taken' or null. id: the tool that is being changed. */
export function toolNameProblem(name, tools, id) {
  if (!tidyName(name)) return 'empty';
  return tools.some((tool) => tool.id !== id && isSame(tool.name, name)) ? 'taken' : null;
}

/** "Oven", then "Oven kedua", "Oven ketiga", "Oven 4": the first that is free. */
export function freeName(label, tools) {
  for (let nth = 1; ; nth++) {
    const name = nth === 1 ? label : `${label} ${words.nth[nth] ?? nth}`;
    if (!toolNameProblem(name, tools)) return name;
  }
}

export const usersOf = (toolId, menus) => menus.filter((menu) => menu.kind !== 'package' && menu.toolId === toolId);

/** Menus that could be made in this tool instead: they are in another one of its kind, so their minutes still mean the same. */
export function movableTo(tool, { tools, menus }) {
  const others = new Set(tools.filter((one) => one.kind === tool.kind && one.id !== tool.id).map((one) => one.id));
  return menus.filter((menu) => menu.kind !== 'package' && others.has(menu.toolId));
}

/** An example that moves is still an example: nobody looked at its minutes. */
export const movedTo = (toolId, ids, menus) => menus.map((menu) => (ids.includes(menu.id) ? { ...menu, toolId } : menu));

export const withTool = (tools, tool) => (tools.some((one) => one.id === tool.id) ? tools.map((one) => (one.id === tool.id ? tool : one)) : [...tools, tool]);

/** 'used' by a menu, hidden ones too; 'last': new menus start from an oven, so one stays. Or null: it may go. */
export function stays(tool, { tools, menus }) {
  if (usersOf(tool.id, menus).length) return 'used';
  return tool.kind === 'oven' && tools.filter((one) => one.kind === 'oven').length === 1 ? 'last' : null;
}

/** An example or a blank menu names the first oven; when she deleted that one, it starts in another. */
export function inHerTools(menu, tools) {
  if (!menu.toolId || tools.some((tool) => tool.id === menu.toolId)) return menu;
  return { ...menu, toolId: tools.find((tool) => tool.kind === 'oven')?.id ?? null };
}
