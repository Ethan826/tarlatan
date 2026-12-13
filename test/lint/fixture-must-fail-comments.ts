// The lint fixtures' must-fail table for comments that would switch a rule
// off (dogfood-39 rulings 1 and 2), in src/ and in test/. Each inline
// configuration form has its own fixture, so a file-wide directive cannot
// mask another form: the house rule it names is still reported, as an
// error, on the violation's line, and ESLint's warning that noInlineConfig
// ignores the directive is expected on the directive's line only. Each
// type-checker suppression comment has its own fixture too, and
// `@typescript-eslint/ban-ts-comment` reports it on its line, at error
// severity: `@ts-expect-error` with and without a description,
// `@ts-ignore` and `@ts-nocheck`. The scripts/ fixtures check both
// protections on .js files (review mxkrxfls-eur4wz F1). None holds a type
// error; nothing compiles them, and ESLint reports no compiler errors.
import { type Expected } from "./fixture-expectations.ts"

/** ESLint's severity for an error. */
const error = 2

/** ESLint's severity for a warning. */
const warning = 1

/** The house rule `ruleId` reported as an error at `line`. */
const reported = (ruleId: string, message: string, line: number) => ({
  ruleId,
  message,
  line,
  severity: error,
})

/** The warning for `directive`, ignored by noInlineConfig, at `line`. */
const ignored = (directive: string, line: number): Expected => ({
  ruleId: null,
  message:
    `'${directive}' has no effect because you have 'noInlineConfig' ` +
    "setting in your config.",
  line,
  severity: warning,
})

/** The JSON ban in src/, which each src/ inline fixture's comment names. */
const jsonBan = (line: number) => reported("no-restricted-syntax", "JSON", line)

/** The closed-vocabulary ban in test/, which each test/ fixture names. */
const bareName = (line: number) =>
  reported("no-restricted-syntax", "closed vocabulary", line)

/** ban-ts-comment's report, holding `message`, at `line`. */
const suppression = (message: string, line: number) =>
  reported("@typescript-eslint/ban-ts-comment", message, line)

/** The full ban's message, as opposed to a demand for a description. */
const banned = (directive: string) =>
  `Do not use "@ts-${directive}" because it alters compilation errors.`

/** The suppression fixtures of one tree, each with its expected report. */
const suppressions = (
  tree: string,
): Record<string, ReadonlyArray<Expected>> => ({
  [`${tree}/ts-expect-error.ts`]: [suppression(banned("expect-error"), 4)],
  [`${tree}/ts-expect-error-described.ts`]: [
    suppression(banned("expect-error"), 5),
  ],
  [`${tree}/ts-ignore.ts`]: [suppression('instead of "@ts-ignore"', 3)],
  [`${tree}/ts-nocheck.ts`]: [suppression(banned("nocheck"), 3)],
})

/** ban-ts-comment's full ban of `@ts-expect-error` at `line`. */
const expectError = (line: number) => suppression(banned("expect-error"), line)

// Review F1 (mxkrxfls-eur4wz): the protections cover every file the main
// configuration lints, .js as well as .ts. `bun run limits` also lints
// scripts/, without the typescript-eslint plugin and without
// noInlineConfig, so a directive there may name only a core rule and no
// disable directive is used (the limits run would warn it unused). The
// rule comment's ignored-directive warning shows noInlineConfig covers .js
// files; the four directive forms over a reported rule are the .ts ones.
const scripts: Record<string, ReadonlyArray<Expected>> = {
  "scripts/inline-rule-off.js": [ignored('/* eslint no-console: "off" */', 5)],
  "scripts/ts-expect-error.js": [expectError(3)],
  "scripts/ts-expect-error-described.js": [expectError(3)],
}

export const mustFailComments: Record<string, ReadonlyArray<Expected>> = {
  "src/domain/inline-disable.ts": [
    ignored("/* eslint-disable no-restricted-syntax */", 3),
    jsonBan(4),
  ],
  "src/domain/inline-disable-next-line.ts": [
    ignored("// eslint-disable-next-line no-restricted-syntax", 3),
    jsonBan(4),
  ],
  "src/domain/inline-disable-line.ts": [
    ignored("// eslint-disable-line no-restricted-syntax", 3),
    jsonBan(3),
  ],
  "src/domain/inline-rule-off.ts": [
    ignored('/* eslint no-restricted-syntax: "off" */', 3),
    jsonBan(4),
  ],
  "test/inline-disable.ts": [
    ignored("/* eslint-disable no-restricted-syntax */", 3),
    bareName(4),
  ],
  "test/inline-disable-next-line.ts": [
    ignored("// eslint-disable-next-line no-restricted-syntax", 3),
    bareName(4),
  ],
  "test/inline-disable-line.ts": [
    ignored("// eslint-disable-line no-restricted-syntax", 3),
    bareName(3),
  ],
  "test/inline-rule-off.ts": [
    ignored('/* eslint no-restricted-syntax: "off" */', 3),
    bareName(4),
  ],
  ...suppressions("src/domain"),
  ...suppressions("test"),
  ...scripts,
}
