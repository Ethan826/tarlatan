// `tl-test`'s check of one file argument on text alone (design, "The
// runner, `tl-test`", step 1; D1, F1, A12; dogfood-10 rulings 3, 10 and
// 11), moved here from Features by dogfood-32 ruling 1 so Format's
// decoding of a test command's `example` and Features' run check share
// one rule: Format may not import Features. Pure: no file is read. None of
// this is a boundary: the agent can still put any code in a file a pattern
// allows (design, "Threat model").
import { Array as Arr, Option, Predicate, Result, String, pipe } from "effect"
import picomatch from "picomatch"
import { testPatternOptions } from "./test-commands.ts"
import { TestRefusalReasons, TestRefused } from "./test-runs.ts"

/** Whether one path matches any of a command's patterns. */
export type TestPathMatcher = (path: string) => boolean

/** The characters a component of a plain path may hold (D1). */
const plainComponent = /^[A-Za-z0-9._-]+$/

/** Components that name a directory itself or its parent, never plain (D1). */
const relativeComponents: ReadonlyArray<string> = [".", ".."]

/** What marks a word as a flag: its first character (D1, F1). */
const flagMark = "-"

/**
 * Compiles a command's patterns once with picomatch (A12): a path
 * matches when any pattern does; no pattern matches nothing. A pattern
 * picomatch cannot compile, such as one above its 65,536 characters,
 * matches nothing rather than throwing, so the check stays total; the
 * launch is refused for it first (Features' `uncompilablePattern`).
 */
export const compileTestPatterns = (
  patterns: ReadonlyArray<string>,
): TestPathMatcher => {
  const matchers = Arr.map(patterns, totalPattern)
  return (path) => Arr.some(matchers, matching(path))
}

/**
 * One pattern, compiled with Domain's `testPatternOptions`; the error
 * picomatch throws when it cannot.
 */
export const compiledTestPattern = (
  pattern: string,
): Result.Result<TestPathMatcher, unknown> =>
  Result.try(() => picomatch(pattern, testPatternOptions))

/**
 * Whether `path` is a plain relative path (D1, dogfood-10 ruling 3): one
 * or more components joined by single `/`, each non-empty, not `.` or
 * `..`, and made of `A-Z a-z 0-9 . _ -` only.
 */
export const isPlainTestPath = (path: string): boolean =>
  Arr.every(String.split(path, "/"), isPlainComponent)

/** Whether a word is a flag: its first character is `-` (D1, F1). */
export const isTestFlag = (word: string): boolean =>
  pipe(word, String.startsWith(flagMark))

/**
 * Why one file may not be passed, if it may not: `leading-dash` for a
 * path that begins with `-`, checked first, since only an argument's
 * first character makes it a flag (F1); then `not-plain-path`; then
 * `no-pattern-match`. A later component may begin with `-`.
 */
export const testFileRefusal = (
  matcher: TestPathMatcher,
  file: string,
): Option.Option<TestRefused> =>
  Option.map(
    Arr.findFirst(fileChecks(matcher), ([, fails]) => fails(file)),
    ([reason]) => new TestRefused({ reason, argument: file }),
  )

/** One check of a file: the reason it gives, and whether a file fails it. */
type FileCheck = readonly [TestRefused["reason"], (file: string) => boolean]

/**
 * The checks of one file in the order they are made (F1): a leading `-`,
 * then a path that is not plain, then one no pattern of `matcher` matches.
 */
const fileChecks = (matcher: TestPathMatcher): ReadonlyArray<FileCheck> => [
  [TestRefusalReasons.LeadingDash, isTestFlag],
  [TestRefusalReasons.NotPlainPath, Predicate.not(isPlainTestPath)],
  [TestRefusalReasons.NoPatternMatch, Predicate.not(matcher)],
]

/**
 * One pattern's matcher, or one that matches nothing when the pattern cannot be
 * compiled.
 */
const totalPattern = (pattern: string): TestPathMatcher =>
  Result.getOrElse(compiledTestPattern(pattern), () => matchesNothing)

/** The matcher of a pattern that cannot be compiled: no path matches it. */
const matchesNothing: TestPathMatcher = () => false

/** Whether one component of a path is plain (D1). */
const isPlainComponent = (component: string): boolean =>
  plainComponent.test(component) && !Arr.contains(relativeComponents, component)

/** Whether a compiled pattern matches `path`. */
const matching = (path: string) => (matches: TestPathMatcher) => matches(path)
