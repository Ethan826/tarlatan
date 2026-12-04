// A judgment that the worktree or a file is unusable (a refused worktree check,
// a missing task copy or findings file) expires the waiver.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { unlinkSync } from "node:fs"
import { type Client, Clients } from "../../src/domain/clients.ts"
import { WaiverExpired } from "../../src/domain/events.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import { WorktreeUnready } from "../../src/program/session-git.ts"
import { afterFindings } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import {
  waiverOf,
  armed,
  expiredOf,
  taskCopyOf,
  withCheck,
  stopOf,
} from "./waiver-causes-fixtures.ts"

/**
 * Runs `attempt`, which must fail with `expected`, and requires that
 * `provider`'s waiver expired.
 */
const expiresWaiver = (
  harness: Harness,
  provider: Client,
  attempt: Effect.Effect<unknown, unknown>,
  expected: object,
) =>
  Effect.gen(function* () {
    expect(yield* stopOf(attempt)).toMatchObject(expected)
    expect(yield* expiredOf(harness)).toEqual([
      new WaiverExpired({ waiverId: waiverOf[provider] }),
    ])
  })

const worktreeJudged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    const refused = () =>
      Effect.fail(new WorktreeUnready({ reason: "not locked" }))
    const attempt = implement(withCheck(harness, refused), { waive: false })
    yield* expiresWaiver(harness, Clients.Claude, attempt, {
      _tag: "CommandRefused",
    })
  })

const taskCopyMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    unlinkSync(yield* taskCopyOf(harness))
    const attempt = implement(harness.context, { waive: false })
    yield* expiresWaiver(harness, Clients.Claude, attempt, {
      _tag: "TaskFileChanged",
    })
  })

const findingsMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* armed(harness, Clients.Claude)
    const attempt = correct(harness.context, {
      findingsFile: `${harness.dir}/absent.md`,
      waive: false,
      attest: true,
    })
    yield* expiresWaiver(harness, Clients.Claude, attempt, {
      _tag: "FindingsFileUnreadable",
    })
  })

describe(
  "a judgment that the worktree or a file is " +
    "wrong still expires the waiver",
  () => {
    it.effect("a refused worktree check", () => withHarness({}, worktreeJudged))
    it.effect("a missing task copy", () => withHarness({}, taskCopyMissing))
    it.effect(
      "a missing findings file",
      () => withHarness({ repository: true }, findingsMissing),
      repositoryHarnessMillis,
    )
  },
)
