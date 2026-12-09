// Dogfood-33 ruling 1, through Program: the argv of a Codex session review
// and of a task review, each captured from the production wiring by the
// fake client, equals bytes written out here, with no `--sandbox` and the
// three `-c` profile arguments immediately before the model flags, the
// temporary directory the one granted `write`. The two checks are tested
// apart: a refusal of the stand-in makes no allocation call and starts no
// client; a stand-in that passes with a made directory that fails the
// identity check shows the allocation, its removal and no client start.
// A task review is checked against the full recorded identity: a scratch
// directory in its common git directory is refused. Counterexamples:
// `--sandbox read-only` left in; the worktree granted write; only one of
// the two checks made; a task review checked against the worktree alone.
// New behavior; at the base (fe5c0d1) the review argv holds `--sandbox
// read-only` and no profile.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { realpathSync } from "node:fs"
import { ProfilePathUnsafe } from "../../src/format/claude-settings.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { review } from "../../src/program/review.ts"
import { ReviewScratchFiles } from "../../src/program/review-scratch.ts"
import { taskReview } from "../../src/program/task-review.ts"
import type { IdentityLookup } from "../../src/domain/path-containment.ts"
import { diskIdentity } from "../../src/runtime/launch-entry-identity.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { afterImplement, reviewed, sessionIdOf } from "./handoff-steps.ts"
import { expectedArgv } from "./review-tmpdir-argv-bytes.ts"
import { countingFiles, diskReviewScratchFiles } from "./review-tmpdir-files.ts"
import { temporaryDirectories, tmpDirIn } from "./review-tmpdir-harness.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { reviewContext, reviewedTask } from "./task-review-fixtures.ts"

/** The element after `--output-last-message` in `argv`. */
const lastMessageIn = (argv: ReadonlyArray<string>) =>
  Option.getOrElse(
    Arr.get(argv, argv.indexOf("--output-last-message") + 1),
    () => "",
  )

/** The brief, the last element of `argv`. */
const briefIn = (argv: ReadonlyArray<string>) =>
  Option.getOrElse(Arr.last(argv), () => "")

/** Asserts the last launch's argv against the written-out bytes. */
const lastArgvIsExpected = (harness: Harness, prefix: string) => {
  const launch = Arr.last(harness.client.launches).pipe(Option.getOrUndefined)
  const argv = launch?.argv ?? []
  const tmp = Option.getOrElse(tmpDirIn(launch), () => "")
  const scratch = realpathSync(`${harness.dir}/scratch`)
  expect(tmp.startsWith(`${scratch}/${prefix}`)).toBe(true)
  expect(argv).toEqual(
    expectedArgv({
      codexHome: codexHomePaths(harness.dir).codexHome,
      tmp,
      lastMessage: lastMessageIn(argv),
      brief: briefIn(argv),
    }),
  )
  expect(argv).not.toContain("--sandbox")
  expect(argv).not.toContain("read-only")
}

const sessionReviewArgv = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, codexReviewClean)
    const sessionId = yield* sessionIdOf(harness)
    lastArgvIsExpected(harness, `${sessionId}.${recorded.opId}.`)
  })

const taskReviewArgv = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const recorded = yield* reviewedTask(harness, codexReviewClean)
    lastArgvIsExpected(harness, `task-review.${recorded.opId}.`)
  })

/** The settings' scratch directory replaced by `scratchRoot`. */
const scratchAt = (harness: Harness, scratchRoot: string): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    settings: {
      ...harness.context.settings,
      testRoots: {
        ...harness.context.settings.testRoots,
        scratchRoot: Option.some(scratchRoot),
      },
    },
  },
})

/** Review scratch calls whose preparation answers `root` unchanged. */
const preparedAt = (root: string) =>
  countingFiles({
    ...diskReviewScratchFiles,
    prepareRoot: () => Effect.succeed(root),
  })

const standInRefused = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const inTree = `${harness.worktree.path.toUpperCase()}/scratch`
    const counted = preparedAt(inTree)
    const exit = yield* Effect.exit(
      Effect.provideService(
        review(harness.context, { waive: true, attest: true }),
        ReviewScratchFiles,
        counted.files,
      ),
    )
    const sessionId = yield* sessionIdOf(harness)
    expect(exit).toEqual(
      Exit.fail(
        new ProfilePathUnsafe({
          path: `${inTree}/${sessionId}.profile-check`,
        }),
      ),
    )
    expect(counted.made).toEqual([])
    expect(harness.client.launches).toHaveLength(1)
  })

const madeRefusedByIdentity = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const codexHome = codexHomePaths(harness.dir).codexHome
    const isMade = (path: string) =>
      path.includes("/scratch/") && !path.endsWith("profile-check")
    const homeForMade: IdentityLookup = (path) =>
      isMade(path) ? diskIdentity(codexHome) : diskIdentity(path)
    const counted = countingFiles({
      ...diskReviewScratchFiles,
      identityOf: homeForMade,
    })
    const failed = yield* Effect.flip(
      Effect.provideService(
        review(harness.context, { waive: true, attest: true }),
        ReviewScratchFiles,
        counted.files,
      ),
    )
    expect(counted.made).toHaveLength(1)
    const scratch = `${harness.dir}/scratch`
    const sessionId = yield* sessionIdOf(harness)
    const path = Schema.is(ProfilePathUnsafe)(failed) ? failed.path : ""
    expect(path.startsWith(`${realpathSync(scratch)}/${sessionId}.`)).toBe(true)
    expect(path).not.toContain("profile-check")
    expect(temporaryDirectories(scratch)).toEqual([])
    expect(harness.client.launches).toHaveLength(1)
  })

const taskReviewFullIdentity = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const inCommon = `${harness.worktree.commonDir}/scratch`
    const counted = preparedAt(inCommon)
    const exit = yield* Effect.exit(
      Effect.provideService(
        taskReview(reviewContext(scratchAt(harness, inCommon)), {
          taskFile: harness.taskFile,
          includes: [],
        }),
        ReviewScratchFiles,
        counted.files,
      ),
    )
    expect(exit).toEqual(
      Exit.fail(
        new ProfilePathUnsafe({
          path: `${inCommon}/task-review.profile-check`,
        }),
      ),
    )
    expect(counted.made).toEqual([])
    expect(harness.client.launches).toEqual([])
  })

describe("the review argv through Program (ruling 1)", () => {
  it.effect(
    "of a session review is the written-out bytes",
    () => withHarness({ repository: true }, sessionReviewArgv),
    repositoryHarnessMillis,
  )
  it.effect("of a task review is the written-out bytes", () =>
    withHarness({}, taskReviewArgv),
  )
})

describe("the review profile's two checks (task review 3, F3)", () => {
  it.effect(
    "a stand-in refusal makes no allocation and starts no client",
    () => withHarness({ repository: true }, standInRefused),
    repositoryHarnessMillis,
  )
  it.effect(
    "a made directory refused by identity is allocated, removed, unused",
    () => withHarness({ repository: true }, madeRefusedByIdentity),
    repositoryHarnessMillis,
  )
  it.effect("a task review is checked against its common directory", () =>
    withHarness({}, taskReviewFullIdentity),
  )
})
