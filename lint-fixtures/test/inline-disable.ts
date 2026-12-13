// Must fail (dogfood-39 ruling 1): in a test, a file-wide directive does not
// switch a house rule off; noInlineConfig ignores it, with a warning.
/* eslint-disable no-restricted-syntax */
export const client = "codex"
