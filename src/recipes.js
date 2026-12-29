// Ingredients with their packs, and the recipes that need them. Only the shopping list asks for these: whether an order
// fits does not hang on them. Pure.
import { isSameName, tidyName } from './menus.js';

export const newIngredient = (id) => ({ id, name: '', base: 'g', packSize: null, packPrice: 0, stock: 0 });

/** 'empty', 'taken', or null */
export function ingredientNameProblem(name, ingredients, id) {
  if (!tidyName(name)) return 'empty';
  return ingredients.some((one) => one.id !== id && isSameName(one.name, name)) ? 'taken' : null;
}

/** Every line of a menu that names an ingredient: its dough, its packing, and the packing of its choices. */
const linesOf = (menu) => [...(menu.recipe?.items ?? []), ...(menu.perUnit ?? []), ...(menu.variants ?? []).flatMap((variant) => variant.perUnit ?? [])];

/** Menus that need it, hidden ones too: their amounts would mean nothing without it. */
export const menusWith = (ingredientId, menus) => menus.filter((menu) => linesOf(menu).some((line) => line.ingredientId === ingredientId));

export const hasRecipe = (menu) => Boolean(menu.recipe?.items.length);

/** What one unit is packed in. A choice without packing of its own is packed like its menu. */
export const packingFor = (menu, variantId) => menu.variants?.find(({ id }) => id === variantId)?.perUnit ?? menu.perUnit ?? [];

/** makes: units of the menu that one dough gives. One tray is only a start: she knows her own dough. */
export const newRecipe = (menu) => ({ makes: menu.units, half: false, doughKeeps: false, items: [] });

const isBlank = ({ ingredientId, qty }) => !ingredientId && !qty; // a row that was only opened
const problemIn = (lines) => lines.find((line) => !isBlank(line) && !(line.ingredientId && line.qty > 0));

/** The first line that cannot be kept, or null: { line, kind: 'ingredient' or 'amount' } */
export function recipeProblem(menu) {
  const line = problemIn(linesOf(menu));
  return line ? { line, kind: line.ingredientId ? 'amount' : 'ingredient' } : null;
}

const kept = (lines) => lines.filter((line) => !isBlank(line)).map(({ ingredientId, qty }) => ({ ingredientId, qty }));

/** The menu as it is kept: blank rows are gone, and so is a recipe without ingredients. */
export function withRecipe({ recipe, perUnit, ...menu }) {
  const items = kept(recipe?.items ?? []);
  const packing = kept(perUnit ?? []);
  return {
    ...menu,
    ...(items.length && { recipe: { ...recipe, items } }),
    ...(packing.length && { perUnit: packing }),
    ...(menu.variants && { variants: menu.variants.map(({ perUnit: own, ...variant }) => {
      const lines = kept(own ?? []);
      return { ...variant, ...(lines.length && { perUnit: lines }) };
    }) }),
  };
}
