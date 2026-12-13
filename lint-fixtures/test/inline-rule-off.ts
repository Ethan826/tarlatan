// Must fail (dogfood-39 ruling 1): in a test, a rule configuration comment
// does not switch a house rule off; noInlineConfig ignores it.
/* eslint no-restricted-syntax: "off" */
export const client = "codex"
