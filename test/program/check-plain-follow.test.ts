// A plain `tl check` never reads its output through the follower
// (correction F3 of review mxene088-rc78xu): production gives a check
// without `--follow` the follower `followerOf(false, ...)`, so the check's
// files are never read from an open output and `show` is never called
// while an entry runs. Counterexample: the follower started for every
// check with only `show` made a no-op, which still reads, copies and
// decodes every byte on each poll. The guard: `followerOf(true, ...)`
// reads through the same files.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { Passed } from "../../src/domain/check-endings.ts"
import { followerOf } from "../../src/program/check-follow.ts"
import { type CheckFiles, checkFiles } from "../../src/runtime/check-files.ts"
import { checkContextOf, checked, oneCommand } from "./check-harness.ts"
import { afterImplement } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** What a check read through its files and showed. */
interface Seen {
  /** The position of each read from an open output. */
  readonly reads: Array<number>
  readonly shown: Array<string>
}

/** The real check files, each read from an open output recorded. */
const countedFiles = (seen: Seen): CheckFiles => ({
  ...checkFiles,
  readFrom: (descriptor, position) =>
    Effect.andThen(
      Effect.sync(() => seen.reads.push(position)),
      checkFiles.readFrom(descriptor, position),
    ),
})

/** One check with the follower `followerOf(follow, ...)`; what it saw. */
const checkedWith = (harness: Harness, follow: boolean) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const seen: Seen = { reads: [], shown: [] }
    const files = countedFiles(seen)
    const show = (line: string) => Effect.sync(() => seen.shown.push(line))
    const context = checkContextOf(harness, Option.some(oneCommand()), {
      checkFiles: files,
      show,
      followEntry: followerOf(follow, files, show),
    })
    const result = yield* checked(context)
    expect(result.outcome).toEqual(new Passed())
    return seen
  })

const plainReadsNothing = (harness: Harness) =>
  Effect.gen(function* () {
    const seen = yield* checkedWith(harness, false)
    expect(seen).toEqual({ reads: [], shown: [] })
  })

const followReads = (harness: Harness) =>
  Effect.gen(function* () {
    const seen = yield* checkedWith(harness, true)
    expect(seen.reads.length).toBeGreaterThan(0)
  })

describe("the follower only for --follow (correction F3)", () => {
  it.effect(
    "a plain check never reads its output through the follower",
    () => withHarness({ repository: true }, plainReadsNothing),
    repositoryHarnessMillis,
  )
  it.effect(
    "a check with --follow reads its output through the follower",
    () => withHarness({ repository: true }, followReads),
    repositoryHarnessMillis,
  )
})
