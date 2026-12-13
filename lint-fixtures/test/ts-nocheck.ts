// Must fail (dogfood-39 ruling 2): in a test, a file-wide type-checker
// suppression, refused alone in its own fixture, before any statement.
// @ts-nocheck
export const count = 0
