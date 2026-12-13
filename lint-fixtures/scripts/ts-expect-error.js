// Must fail (dogfood-39 ruling 2, review F1): a bare type-checker
// suppression in a .js file the main configuration lints.
// @ts-expect-error
export const count = 0
