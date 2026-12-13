// Must fail (dogfood-39 ruling 2, review F1): a described type-checker
// suppression in a .js file the main configuration lints.
// @ts-expect-error: the count is checked at run time instead
export const count = 0
