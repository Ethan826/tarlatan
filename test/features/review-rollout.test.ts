// Which rollout a review records (dogfood-9 owner ruling 8): exactly one
// distinct thread id from the stream and exactly one matching file in the
// reviewer's sessions tree, or the reason there is not; and, for status,
// each review of the open session with the rollout event batch F recorded
// for it, if any.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import {
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
} from "../../src/domain/events.ts"
import { ThreadId } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  reviewRollouts,
  singleRollout,
  singleThread,
} from "../../src/features/review-rollout.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  finished,
  hash,
  intended,
  opId,
  opened,
  sessionId,
} from "./session-fixtures.ts"

const threadA = ThreadId.make("01a212e5-5268-75a3-a85b-dfc74e647ccd")
const threadB = ThreadId.make("01a212e5-5268-75a3-a85b-000000000000")

/** The reviewer's sessions tree in a test. */
const sessions = "/state/codex-home/codex/sessions"

describe("singleThread", () => {
  it("is the one id, read once or more", () => {
    expect(singleThread([Result.succeed(threadA)])).toEqual(
      Result.succeed(threadA),
    )
    expect(
      singleThread([Result.succeed(threadA), Result.succeed(threadA)]),
    ).toEqual(Result.succeed(threadA))
  })

  it("refuses a stream with no thread", () => {
    expect(singleThread([])).toEqual(
      Result.fail("the review's stream started no thread"),
    )
  })

  it("refuses two distinct ids, naming both", () => {
    expect(
      singleThread([Result.succeed(threadA), Result.succeed(threadB)]),
    ).toEqual(
      Result.fail(
        `the review's stream started 2 threads: ${threadA}, ${threadB}`,
      ),
    )
  })

  it(
    "refuses a thread.started that did " + "not decode, even beside a good one",
    () => {
      expect(
        singleThread([Result.succeed(threadA), Result.fail("bad id: line")]),
      ).toEqual(
        Result.fail("a thread.started event does not decode: bad id: line"),
      )
    },
  )
})

describe("singleRollout", () => {
  const match =
    `${sessions}/2026/11/29/` + `rollout-2026-11-29T10-23-45-${threadA}.jsonl`

  it(
    "is the one file whose name is rollout-*-<id>.jsonl, in any date " +
      "directory",
    () => {
      const paths = [
        `${sessions}/2026/11/28/rollout-2026-11-28T23-59-59-${threadB}.jsonl`,
        match,
        `${sessions}/2026/11/29/notes-${threadA}.jsonl`,
        `${sessions}/2026/11/29/` +
          `rollout-2026-11-29T10-23-45-${threadA}.jsonl.tmp`,
        `${sessions}/2026/11/29/rollout-${threadA}.jsonl`,
      ]
      expect(singleRollout(paths, threadA)).toEqual(Result.succeed(match))
    },
  )

  it("refuses when no file matches", () => {
    expect(
      Result.isFailure(
        singleRollout(
          [`${sessions}/2026/11/29/rollout-x-${threadB}.jsonl`],
          threadA,
        ),
      ),
    ).toBe(true)
    expect(Result.isFailure(singleRollout([], threadA))).toBe(true)
  })

  it("refuses two matching files, naming both", () => {
    const other =
      `${sessions}/2026/11/30/` + `rollout-2026-11-30T00-00-01-${threadA}.jsonl`
    expect(singleRollout([match, other], threadA)).toEqual(
      Result.fail(`2 rollouts of thread ${threadA}: ${match}, ${other}`),
    )
  })

  it(
    "does not take a file named for an id that only ends with the " +
      "thread's id",
    () => {
      expect(
        Result.isFailure(
          singleRollout([`${sessions}/rollout-x-ff${threadA}.jsonl`], threadA),
        ),
      ).toBe(true)
    },
  )
})

describe("reviewRollouts", () => {
  const recorded = new ReviewRolloutRecorded({
    sessionId,
    opId: opId(2),
    threadId: threadA,
    sourcePath: `${sessions}/rollout-x-${threadA}.jsonl`,
    rolloutPath: "/state/s-1.op-2.rollout.jsonl",
    rolloutSha256: hash,
  })
  const missing = new ReviewRolloutMissing({
    sessionId,
    opId: opId(3),
    reason: "the review's stream started no thread",
  })
  const elsewhere = new ReviewRolloutMissing({
    sessionId: SessionId.make("s-0"),
    opId: opId(4),
    reason: "other",
  })
  const events = [
    opened(),
    intended(1),
    finished(1, new Success()),
    intended(2, Roles.Reviewer),
    finished(2, new Success()),
    recorded,
    intended(3, Roles.Reviewer),
    finished(3, new Success()),
    missing,
    intended(4, Roles.Reviewer),
    elsewhere,
  ]

  it(
    "lists each review with its recorded, missing or absent rollout " +
      "event, and no other role",
    () => {
      const rollouts = Option.match(openSessionOf(foldSession(events).state), {
        onNone: () => [],
        onSome: (session) => reviewRollouts(session, events),
      })
      expect(rollouts).toEqual([
        { opId: opId(2), recorded: Option.some(recorded) },
        { opId: opId(3), recorded: Option.some(missing) },
        { opId: opId(4), recorded: Option.none() },
      ])
    },
  )
})
