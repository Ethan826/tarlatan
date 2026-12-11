// The 0.3.6 baseline of dogfood-37 (ruling 9; owner ruling R2 of
// dogfood-36: no test depends on git tags or history). The golden,
// test/fixtures/briefs/v036-window-briefs.json, holds what v0.3.6's own
// Program and Format give the sessions of window-briefs-scenarios.ts, end
// to end (correction F3): the review and correction briefs its clients
// received, and the replay's recorded log with the state v0.3.6's fold
// and encoding give that log (correction F4) and the state v0.3.6's
// `status` printed for it (gate F1). Every run-specific value is written
// as a placeholder: the paths and session id `normalized` replaces and
// every operation id in a brief; in the log, the state and the status,
// the paths and session id, and each object name or digest numbered by
// its first appearance, so that equal names stay equal; in the status,
// every operation id too.
//
// This module, window-briefs-scenarios.ts, window-briefs-replay.ts and
// window-briefs-baseline.test.ts use only harness and source APIs v0.3.6
// has. The coordinator copies the four into the v0.3.6 release worktree,
// runs the baseline test there with TL_WINDOW_GOLDEN_OUT naming this
// worktree's golden, and removes the copies. The command, run from this
// worktree's root as one line, its pieces joined by spaces:
//
//   here="$PWD" && rel="$HOME/Desktop/tarlatan-release/v0.3.6" &&
//   cp test/program/window-briefs-scenarios.ts
//   test/program/window-briefs-golden.ts
//   test/program/window-briefs-replay.ts
//   test/program/window-briefs-baseline.test.ts "$rel/test/program/" &&
//   (cd "$rel" && TL_WINDOW_GOLDEN_OUT=
//   "$here/test/fixtures/briefs/v036-window-briefs.json"
//   bun --bun vitest run test/program/window-briefs-baseline.test.ts);
//   rm "$rel/test/program/window-briefs-scenarios.ts"
//   "$rel/test/program/window-briefs-golden.ts"
//   "$rel/test/program/window-briefs-replay.ts"
//   "$rel/test/program/window-briefs-baseline.test.ts"
//
// with no space after `TL_WINDOW_GOLDEN_OUT=`; `generateCommand` holds it
// exactly, and the golden records it. In that mode the test writes the
// golden, then compares against what it wrote, so the run also checks
// that v0.3.6's fold of the stored log is the stored state. Run it twice
// and compare the two files before logging the golden with `tl change`.
// The implementer does not write it.
import { Array as Arr, Option, Record, Schema } from "effect"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { dirname } from "node:path"
import { ChangeRecorded, Intended } from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { normalized } from "./brief-035-golden.ts"
import type { Harness } from "./session-harness-types.ts"
import { repositoryRoot } from "./session-harness-constants.ts"

/** Where the golden lies in this worktree. */
export const goldenPath =
  `${repositoryRoot}/test/fixtures/briefs/` + "v036-window-briefs.json"

/** The copy-and-run command that generates the golden (module comment). */
export const generateCommand = [
  'here="$PWD" && rel="$HOME/Desktop/tarlatan-release/v0.3.6" &&',
  "cp test/program/window-briefs-scenarios.ts",
  "test/program/window-briefs-golden.ts",
  "test/program/window-briefs-replay.ts",
  'test/program/window-briefs-baseline.test.ts "$rel/test/program/" &&',
  '(cd "$rel" && TL_WINDOW_GOLDEN_OUT=' +
    '"$here/test/fixtures/briefs/v036-window-briefs.json"',
  "bun --bun vitest run test/program/window-briefs-baseline.test.ts);",
  'rm "$rel/test/program/window-briefs-scenarios.ts"',
  '"$rel/test/program/window-briefs-golden.ts"',
  '"$rel/test/program/window-briefs-replay.ts"',
  '"$rel/test/program/window-briefs-baseline.test.ts"',
].join(" ")

/** The golden to write when generating; none otherwise. */
export const writingTo = Option.fromNullishOr(process.env.TL_WINDOW_GOLDEN_OUT)

/** The golden this run reads: the one it writes when generating. */
const goldenFile = () => Option.getOrElse(writingTo, () => goldenPath)

/**
 * The replay's stored log, one event body per entry, its state, and the
 * state `status` printed for it (gate F1), absent in a golden generated
 * before the status was stored.
 */
const StoredReplay = Schema.Struct({
  log: Schema.Array(Schema.String),
  state: Schema.String,
  status: Schema.optionalKey(Schema.String),
})

/** The replay as the golden stores it. */
export type StoredReplay = typeof StoredReplay.Type

/** The golden file's shape. */
const Golden = Schema.fromJsonString(
  Schema.Struct({
    generatedBy: Schema.String,
    briefs: Schema.Record(Schema.String, Schema.String),
    replay: Schema.optionalKey(StoredReplay),
  }),
)

/** The golden file's contents. */
type Golden = typeof Golden.Type

/** The golden; empty when the file is absent or not of its shape. */
const goldenNow = (): Golden => {
  const empty: Golden = { generatedBy: generateCommand, briefs: {} }
  return existsSync(goldenFile())
    ? Option.getOrElse(
        Schema.decodeUnknownOption(Golden)(readFileSync(goldenFile(), "utf8")),
        () => empty,
      )
    : empty
}

/** Writes `golden` to the file this run writes. */
const writeGolden = (golden: Golden) => {
  const file = goldenFile()
  if (!existsSync(dirname(file))) mkdirSync(dirname(file))
  writeFileSync(file, `${JSON.stringify(golden, null, 2)}\n`)
}

/** The golden brief under `key`; a text naming the gap when it has none. */
export const goldenBrief = (key: string) =>
  goldenNow().briefs[key] ?? `no golden brief ${key} in ${goldenFile()}`

/** Writes `text` as the golden brief under `key`, keeping the rest. */
export const writeGoldenBrief = (key: string, text: string) => {
  const golden = goldenNow()
  writeGolden({
    ...golden,
    generatedBy: generateCommand,
    briefs: { ...golden.briefs, [key]: text },
  })
}

/** The golden's stored replay; none when it has none. */
export const goldenReplay = (): Option.Option<StoredReplay> =>
  Option.fromNullishOr(goldenNow().replay)

/** Writes `replay` as the golden's stored replay, keeping the rest. */
export const writeGoldenReplay = (replay: StoredReplay) => {
  writeGolden({ ...goldenNow(), generatedBy: generateCommand, replay })
}

/** Every operation id of `events`: each attempt's and each change's. */
const opIdsOf = (events: ReadonlyArray<ProjectEvent>) =>
  Arr.dedupe(
    Arr.flatMap(events, (event) =>
      Schema.is(Intended)(event) || Schema.is(ChangeRecorded)(event)
        ? [event.opId]
        : [],
    ),
  )

/** `pairs` with the longest value first, so no shorter one splits it. */
const longestFirst = (pairs: ReadonlyArray<readonly [string, string]>) =>
  Arr.sort(
    Arr.filter(pairs, ([value]) => value.length > 0),
    (a: readonly [string, string], b: readonly [string, string]) =>
      a[0].length === b[0].length ? 0 : a[0].length > b[0].length ? -1 : 1,
  )

/** `text` with each pair's value written as its placeholder. */
const replacedAll = (
  text: string,
  pairs: ReadonlyArray<readonly [string, string]>,
) =>
  Arr.reduce(longestFirst(pairs), text, (done, [value, placeholder]) =>
    done.split(value).join(placeholder),
  )

/**
 * `text` with each operation id of `events`, longest first, written as
 * `golden-op-<n>`, numbered in log order.
 */
export const opsNumbered = (
  text: string,
  events: ReadonlyArray<ProjectEvent>,
) =>
  replacedAll(
    text,
    Arr.map(
      opIdsOf(events),
      (opId, index) => [opId, `golden-op-${String(index + 1)}`] as const,
    ),
  )

/**
 * `text` with its operation ids numbered ({@link opsNumbered}), then the
 * run-specific values `normalized` replaces written as its placeholders.
 */
export const normalizedWithOps = (
  text: string,
  harness: Harness,
  sessionId: string,
  events: ReadonlyArray<ProjectEvent>,
) => normalized(opsNumbered(text, events), harness, sessionId)

/** An object name (40 hex digits) or a SHA-256 digest (64). */
const objectOrDigest = /\b(?:[0-9a-f]{64}|[0-9a-f]{40})\b/g

/**
 * `texts` with the harness's paths written as `normalized` writes them,
 * the session id (a whole slug, not a prefix of a longer one) as
 * `golden-session`, and each object name or digest replaced by its number
 * of first appearance across `texts`, in order, padded with zeros to its
 * own length: equal names stay equal and distinct ones distinct, and each
 * is still a valid name for the schemas that decode it.
 */
export const numberedTexts = (
  texts: ReadonlyArray<string>,
  harness: Harness,
  sessionId: string,
): ReadonlyArray<string> => {
  const names = Arr.dedupe(
    Arr.flatMap(texts, (text) =>
      Arr.map(Arr.fromIterable(text.matchAll(objectOrDigest)), (m) => m[0]),
    ),
  )
  const numbers = Record.fromEntries(
    Arr.map(
      names,
      (name, index) =>
        [name, String(index + 1).padStart(name.length, "0")] as const,
    ),
  )
  const session = new RegExp(`(?<![a-z0-9-])${sessionId}(?![a-z0-9-])`, "g")
  return Arr.map(texts, (text) =>
    replacedAll(text, [
      [harness.worktree.path, "/golden/worktree"],
      [harness.worktree.gitDir, "/golden/git-dir"],
      [harness.worktree.commonDir, "/golden/common-dir"],
      [realpathSync(harness.dir), "/golden/harness"],
      [harness.dir, "/golden/harness"],
    ])
      .replace(session, "golden-session")
      .replace(objectOrDigest, (name) => numbers[name] ?? name),
  )
}
