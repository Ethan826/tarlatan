// The lint fixture runner's checks (fixtures.test.ts), apart so they can be
// tested on made-up reports (fixture-reports.test.ts): whether a fixture
// reported what its manifest expects, and which messages with no rule are
// parse errors. Since dogfood-39 (ruling 1; task review F3) the main
// configuration sets `noInlineConfig`, and ESLint reports each directive it
// ignores as a warning with a null rule id; a manifest entry may expect
// that warning on its designated line, as limits.test.ts does for the
// limits fixture, and every other null-rule message is still a parse error.
import type { Expected } from "./fixture-expectations.ts"

/** One message ESLint reported, with the fields the checks read. */
export interface Found {
  readonly ruleId: string | null
  readonly message: string
  readonly line: number
  readonly severity: number
}

/** A linted file's messages. */
export interface LintedFile {
  readonly messages: ReadonlyArray<Found>
}

/** Each linted file by its path under the fixture root. */
export type Linted = Readonly<Record<string, LintedFile>>

/** Each must-fail fixture's expected reports, by its path. */
export type Manifest = Readonly<Record<string, ReadonlyArray<Expected>>>

/**
 * Whether `found`'s message is the one `want` names: a part of it for a
 * rule's report, the whole of it for a message with no rule (review
 * mxksspmz-7gh8p1 F1), so an entry holding only the ignored-directive
 * suffix cannot stand for whichever directive is ignored on its line.
 */
const messageMatches = (found: Found, want: Expected): boolean =>
  want.message === undefined ||
  (want.ruleId === null
    ? found.message === want.message
    : found.message.includes(want.message))

/** Whether `found` is the report `want` describes. */
export const matches = (found: Found, want: Expected): boolean =>
  found.ruleId === want.ruleId &&
  messageMatches(found, want) &&
  (want.line === undefined || found.line === want.line) &&
  (want.severity === undefined || found.severity === want.severity)

/** Whether `result` holds the report `want` describes. */
export const isReported = (
  result: LintedFile | undefined,
  want: Expected,
): boolean => (result?.messages ?? []).some((found) => matches(found, want))

/** ESLint's severity for a warning, the ignored directive's. */
const warning = 1

/** The text that ends ESLint's warning for a directive it ignores. */
const ignoredDirective =
  "has no effect because you have 'noInlineConfig' setting in your config."

/**
 * Whether `want` designates the ignored-directive warning in full: a null
 * rule id, a line, warning severity, and a message that is that warning's
 * (review mxkrxfls-eur4wz F2). An entry missing any of them excuses nothing,
 * so `{ ruleId: null, line: 3 }` cannot excuse a parse error on line 3.
 */
const designatesNotice = (want: Expected): boolean =>
  want.ruleId === null &&
  want.line !== undefined &&
  want.severity === warning &&
  (want.message?.endsWith(ignoredDirective) ?? false)

/**
 * Whether `found`, a message with no rule, is a directive warning that
 * `expected` designates for its line, message and severity.
 */
const isExpectedNotice = (
  expected: ReadonlyArray<Expected>,
  found: Found,
): boolean =>
  expected.some((want) => designatesNotice(want) && matches(found, want))

/**
 * Every message with no rule in `linted` that `manifest` does not expect
 * at its line, as `file:line: message`: a parse error, or a directive
 * warning no entry designates.
 */
export const parseErrorsIn = (
  manifest: Manifest,
  linted: Linted,
): ReadonlyArray<string> =>
  Object.entries(linted).flatMap(([file, result]) =>
    result.messages
      .filter(
        (found) =>
          found.ruleId === null &&
          !isExpectedNotice(manifest[file] ?? [], found),
      )
      .map((found) => `${file}:${String(found.line)}: ${found.message}`),
  )
