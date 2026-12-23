// The rules for the file patterns of a test command, apart from
// test-commands.ts because they hold the picomatch compile check.
import {
  Array as Arr,
  Combiner,
  Formatter,
  Iterable,
  Option,
  Result,
  String,
} from "effect"
import picomatch from "picomatch"
import { testPatternOptions } from "../domain/test-commands.ts"

/**
 * What a pattern may not begin with: an absolute path, a flag, or a wildcard
 * that could match one (D1, F1).
 */
const patternStarts: ReadonlyArray<readonly [string, string]> = [
  ["/", "is absolute"],
  ["-", "starts with -"],
  ["*", "starts with a wildcard"],
  ["?", "starts with a wildcard"],
  ["[", "starts with a wildcard"],
]

/** The prefix picomatch removes from a pattern before matching. */
const currentDirectoryPrefix = "./"

/** The offset when no leading prefix has been stripped. */
const unstrippedOffset = 0

/**
 * An extended glob: one of picomatch's extglob markers `@`, `+`, `*`, `?`
 * and `!` before `(`, which ruling 1 refuses though the shared options
 * read it as plain text. Only this form is refused, so a character class
 * such as `[a+]` stays accepted (correction 5, finding F5).
 */
const extendedGlob = /[@+*?!]\(/

/**
 * picomatch's options for the compile check: Domain's, with `debug`, so a
 * pattern whose regular expression is invalid, such as the range
 * `[z-a]`, throws instead of silently becoming a pattern that never
 * matches (review finding F5). `debug` only changes that.
 */
const compileCheckOptions = { ...testPatternOptions, debug: true } as const

/** No pattern, or a refused one. */
export const filesFlaw = (
  files: ReadonlyArray<string>,
): Option.Option<string> =>
  Arr.isReadonlyArrayEmpty(files)
    ? Option.some("has no file patterns")
    : Option.map(
        Arr.head(Arr.getSomes(Arr.map(files, patternFlaw))),
        ([pattern, why]) =>
          `has the file pattern ${Formatter.formatJson(pattern)}, which ${why}`,
      )

/** Why one pattern is refused, with the pattern, if it is. */
const patternFlaw = (
  pattern: string,
): Option.Option<readonly [string, string]> =>
  Option.map(patternWhy(pattern), (why) => [pattern, why] as const)

/**
 * The first rule one pattern breaks (D1, A12; dogfood-11 ruling 1). The
 * rules on how a pattern begins apply to the pattern as picomatch matches
 * it, every leading `./` removed ({@link effectivePattern}), so `./*` and
 * `./-file` are refused as `*` and `-file` are (correction 4, finding F3).
 */
const patternWhy = (pattern: string): Option.Option<string> => {
  const effective = effectivePattern(pattern)
  return String.isEmpty(effective)
    ? Option.some("is empty")
    : Option.orElse(
        Option.map(
          Arr.findFirst(patternStarts, ([start]) =>
            String.startsWith(start)(effective),
          ),
          ([, why]) => why,
        ),
        () => patternBodyWhy(pattern),
      )
}

/**
 * A pattern with every leading `./` removed: what
 * picomatch matches, since it strips that prefix (correction 4, finding
 * F3). Removing every repeat, not only the first picomatch strips, is the
 * stricter reading.
 */
const effectivePattern = (pattern: string): string =>
  String.slice(
    Iterable.reduce(
      Iterable.unfold(0, prefixStep(pattern)),
      unstrippedOffset,
      Combiner.last<number>().combine,
    ),
  )(pattern)

/** Advances past one leading prefix at the current offset. */
const prefixStep = (pattern: string) => (offset: number) => {
  const next = offset + String.length(currentDirectoryPrefix)
  return Option.map(
    Option.liftPredicate(
      next,
      () => String.slice(offset, next)(pattern) === currentDirectoryPrefix,
    ),
    (index) => [index, index] as const,
  )
}

/**
 * A brace, a negation, an extended glob, a `..` component, or a pattern
 * picomatch cannot compile: ruling 1's rules and no others, so a pattern
 * they pass that compiles, such as `test/[a+].ts`, is accepted (correction
 * 5, finding F5).
 */
const patternBodyWhy = (pattern: string): Option.Option<string> =>
  Option.orElse(
    Option.map(
      Arr.findFirst(bodyRules, ([holds]) => holds(pattern)),
      ([, why]) => why,
    ),
    () => compileWhy(pattern),
  )

// The checks below stay above `bodyRules`, which lists them as the module
// loads.
/** Whether a pattern holds `{` or `}`. */
const hasBrace = (pattern: string): boolean =>
  String.includes("{")(pattern) || String.includes("}")(pattern)

/** Whether a pattern holds an extended glob; see {@link extendedGlob}. */
const hasExtendedGlob = (pattern: string): boolean => extendedGlob.test(pattern)

/** Whether a pattern has a `..` path component. */
const hasParentComponent = (pattern: string): boolean =>
  Arr.contains(String.split(pattern, "/"), "..")

/**
 * The body rules in the order they are checked: each a test of the pattern
 * and the reason it gives (ruling 1).
 */
const bodyRules: ReadonlyArray<
  readonly [(pattern: string) => boolean, string]
> = [
  [hasBrace, "holds a brace"],
  [String.includes("!"), "holds !"],
  [hasExtendedGlob, "holds an extended glob"],
  [hasParentComponent, "holds a .. component"],
]

/**
 * Why picomatch cannot compile a pattern with Domain's options, if it cannot.
 */
const compileWhy = (pattern: string): Option.Option<string> =>
  Result.isSuccess(Result.try(() => picomatch(pattern, compileCheckOptions)))
    ? Option.none()
    : Option.some("cannot be compiled")
