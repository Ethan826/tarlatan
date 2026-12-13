// Must fail (dogfood-39 ruling 1): in a test, a next-line directive does not
// switch a house rule off; noInlineConfig ignores it, with a warning.
// eslint-disable-next-line no-restricted-syntax
export const client = "codex"
