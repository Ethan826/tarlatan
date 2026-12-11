// v0.3.5's whole editing briefs, for the whole-brief comparisons of
// dogfood-36 ruling 6 (owner ruling R2: no test depends on git tags or
// history). The golden, test/fixtures/briefs/v035-all-files-briefs.json,
// holds the four all-files briefs (Claude's and Codex's, implement and
// correct) of test-brief-launch-pass-as.test.ts, each rendered by
// v0.3.5's own `src/format/brief.ts` from the input production gave this
// build's renderer in that test, with every run-specific value
// (`normalized`) written as a placeholder. A test compares the brief it
// captured, normalized the same way, with the golden's.
//
// The golden was generated once, with v0.3.5's src/ unpacked outside the
// test (the only step that reads the tag) and the test run with
// TL_BRIEF_035_SRC naming that directory ({@link generateCommand}); in
// that mode the test writes the golden instead of reading it. No module
// of this checkout renders the expected text, so a change to any section
// of an all-files brief fails the comparison.
import { Array as Arr, Option, Predicate, Schema } from "effect"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { dirname } from "node:path"
import type { Harness } from "./session-harness-types.ts"
import { repositoryRoot } from "./session-harness-constants.ts"

/** Where the golden lies. */
export const goldenPath =
  `${repositoryRoot}/test/fixtures/briefs/` + "v035-all-files-briefs.json"

/** The command that generated the golden, run from the repository root. */
export const generateCommand =
  'src035="$(mktemp -d)" && git archive v0.3.5 src | tar -x -C "$src035" ' +
  '&& ln -s "$PWD/node_modules" "$src035/node_modules" ' +
  '&& TL_BRIEF_035_SRC="$src035" bun --bun vitest run ' +
  "test/program/test-brief-launch-pass-as.test.ts"

/** The directory holding v0.3.5's src/ when generating; none otherwise. */
export const generatingFrom = Option.fromNullishOr(process.env.TL_BRIEF_035_SRC)

/** The golden file's shape. */
const Golden = Schema.fromJsonString(
  Schema.Struct({
    generatedBy: Schema.String,
    briefs: Schema.Record(Schema.String, Schema.String),
  }),
)

/**
 * The golden's briefs, by key; empty when the file is absent or not of
 * the golden's shape, so each comparison then fails naming the gap.
 */
const goldenBriefs = (): Readonly<Record<string, string>> =>
  existsSync(goldenPath)
    ? Option.getOrElse(
        Option.map(
          Schema.decodeUnknownOption(Golden)(readFileSync(goldenPath, "utf8")),
          (golden) => golden.briefs,
        ),
        () => ({}),
      )
    : {}

/** The golden brief under `key`; a text naming the gap when it has none. */
export const goldenBrief = (key: string) =>
  goldenBriefs()[key] ?? `no golden brief ${key} in ${goldenPath}`

/** Writes `text` as the golden brief under `key`, keeping the others. */
export const writeGoldenBrief = (key: string, text: string) => {
  const golden = {
    generatedBy: generateCommand,
    briefs: { ...goldenBriefs(), [key]: text },
  }
  if (!existsSync(dirname(goldenPath))) mkdirSync(dirname(goldenPath))
  writeFileSync(goldenPath, `${JSON.stringify(golden, null, 2)}\n`)
}

/** A full Git object name, which a run's commits make different each time. */
const objectName = /\b[0-9a-f]{40}\b/g

/**
 * `text` with each run-specific value of `harness`'s session `sessionId`
 * written as a placeholder: the worktree's, Git directories' and
 * harness's paths (longest first, so a path inside another keeps its
 * own), the session id and every full Git object name.
 */
export const normalized = (
  text: string,
  harness: Harness,
  sessionId: string,
) => {
  const placeholders: ReadonlyArray<readonly [string, string]> = [
    [harness.worktree.path, "/golden/worktree"],
    [harness.worktree.gitDir, "/golden/git-dir"],
    [harness.worktree.commonDir, "/golden/common-dir"],
    [realpathSync(harness.dir), "/golden/harness"],
    [harness.dir, "/golden/harness"],
    [sessionId, "golden-session"],
  ]
  const longestFirst = Arr.sort(
    Arr.filter(placeholders, ([value]) => value.length > 0),
    (a: readonly [string, string], b: readonly [string, string]) =>
      a[0].length === b[0].length ? 0 : a[0].length > b[0].length ? -1 : 1,
  )
  return Arr.reduce(longestFirst, text, (done, [value, placeholder]) =>
    done.split(value).join(placeholder),
  ).replace(objectName, "0".repeat(40))
}

/**
 * The text `module`'s function `name` returns for `input`; none when the
 * module has no such function or it returns no string. Used only when
 * generating, on v0.3.5's module.
 */
export const renderedBy = (
  module: unknown,
  name: string,
  input: unknown,
): Option.Option<string> => {
  const renderer = Predicate.hasProperty(module, name)
    ? module[name]
    : undefined
  return Predicate.isFunction(renderer)
    ? Option.filter(
        Option.some<unknown>(Reflect.apply(renderer, undefined, [input])),
        Predicate.isString,
      )
    : Option.none()
}
