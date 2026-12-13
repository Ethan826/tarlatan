// Must fail (dogfood-39 ruling 1): a rule configuration comment does not
// switch a house rule off; noInlineConfig ignores it, with a warning.
/* eslint no-restricted-syntax: "off" */
export const read = (text: string): unknown => JSON.parse(text)
