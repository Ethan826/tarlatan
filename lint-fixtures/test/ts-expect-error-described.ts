// Must fail (dogfood-39 ruling 2): in a test, a type-checker suppression
// with a description of at least 10 characters, which strictTypeChecked's
// own setting ("allow-with-description") would accept. Nothing compiles
// the fixtures, so the comment needs no type error after it.
// @ts-expect-error: the count is checked at run time instead
export const count = 0
