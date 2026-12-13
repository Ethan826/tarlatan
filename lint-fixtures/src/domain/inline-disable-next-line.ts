// Must fail (dogfood-39 ruling 1): a next-line directive does not switch a
// house rule off; noInlineConfig ignores it, with a warning on its line.
// eslint-disable-next-line no-restricted-syntax
export const read = (text: string): unknown => JSON.parse(text)
