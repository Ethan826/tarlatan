// Must fail (dogfood-39 ruling 1): a file-wide directive does not switch a
// house rule off; noInlineConfig ignores it, with a warning on its line.
/* eslint-disable no-restricted-syntax */
export const read = (text: string): unknown => JSON.parse(text)
