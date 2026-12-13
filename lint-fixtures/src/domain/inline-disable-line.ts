// Must fail (dogfood-39 ruling 1): a same-line directive does not switch a
// house rule off; noInlineConfig ignores it, with a warning on its line.
export const read = (text: string): unknown => JSON.parse(text) // eslint-disable-line no-restricted-syntax
