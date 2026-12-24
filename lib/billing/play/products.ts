const products = new Map([
  ["talktheme_credit_1", 1],
  ["talktheme_credit_2", 2],
  ["talktheme_credit_5", 5],
]);

export function playUnits(sku: string) {
  return products.get(sku);
}
