// Must fail (dogfood-39 ruling 1, review F1): in a .js file a rule comment
// is ignored too. It names a core rule, since `bun run limits` also lints
// this file without the typescript-eslint plugin; the ignored directive's
// warning is what shows noInlineConfig applies here.
/* eslint no-console: "off" */
export const count = 0
