// Must fail (dogfood-39 ruling 2): a file-wide type-checker suppression,
// refused alone in its own fixture, before the first statement.
// @ts-nocheck
export const count = 0
