// Must fail (dogfood-39 ruling 1): in a test, a same-line directive does not
// switch a house rule off; noInlineConfig ignores it, with a warning.
export const client = "codex" // eslint-disable-line no-restricted-syntax
