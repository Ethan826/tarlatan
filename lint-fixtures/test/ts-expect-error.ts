// Must fail (dogfood-39 ruling 2): in a test, a type-checker suppression
// with no description. Nothing compiles the fixtures and ESLint reports no
// compiler errors, so the comment needs no type error after it.
// @ts-expect-error
export const count = 0
