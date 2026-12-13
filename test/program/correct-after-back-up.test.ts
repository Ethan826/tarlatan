// A correction launched after a back-up (dogfood-8b owner ruling 4; task
// review findings F3 and F4), over the handoff harness with a real
// worktree. The session implements, reviews (R1, asking for changes),
// corrects R1 and reviews again (R2); a hand-built back-up to R1 refunds
// the correction, the owner puts the worktree back on R1's tree, and
// corrects R1 again with other findings. The second correction's
// `Intended` records round 1 again, the round the corrections counted
// give, not the total of corrections launched (which would give 2); and
// each correction's findings keep their own copy, so the first
// `HandoffApproved`'s hash still names bytes on disk. The second
// correction's brief carries the implementation's handoff as the prior
// one, never the superseded correction's.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import {
  BackedUp,
  BackUpRequested,
  BackUpToAttempt,
  BriefRecorded,
  HandoffApproved,
  Intended,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { findingsCopyPath } from "../../src/program/findings-file.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { withNotes } from "./findings-draft-fixture.ts"
import {
  afterFindings,
  corrected,
  correctedFrom,
  correctorEdit,
  editing,
  eventsWhere,
  findingsFileOf,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append } from "./session-steps.ts"

/**
 * The text the implementer leaves in `greeting.txt`, which review R1 was
 * handed.
 */
const implementedGreeting = "Hello, world.\n"

/**
 * The owner's second findings, different from the draft the first correction
 * was given: that draft, R1's, with the owner's notes after it (dogfood-40a
 * ruling 5: the file keeps the draft's shape; it held only the title and
 * the line below before).
 */
const otherFindingsOf = (firstDraft: string) =>
  withNotes(firstDraft, "- F1: name Grace instead.\n")

/**
 * The implementer's handoff in `implementerEdit`, which the second correction's
 * brief must carry.
 */
const implementerHandoff = "Wrote the greeting."

/**
 * The first correction's handoff, distinct from every other text of the
 * session.
 */
const supersededHandoff = "Named Ada in the correction the back-up supersedes."

/**
 * The first correction: the corrector's edit, with its own handoff, which
 * the brief of a correction after the back-up must not carry as the prior
 * handoff (owner finding F3: `lastEdit` follows the current line, not
 * log order).
 */
const supersededEdit = editing("Hello, Ada.\n", supersededHandoff)

/** The opIds of the attempts launched in `role`, in log order. */
const launchedAs = (harness: Harness, role: Role) =>
  Effect.map(eventsWhere(harness, Schema.is(Intended)), (intents) =>
    Arr.filter(intents, (intent) => intent.step.role === role),
  )

/**
 * A completed back-up of the open session to attempt R1, refunding the
 * corrections after it.
 */
const backedUpTo = (harness: Harness, review: Intended) =>
  Effect.gen(function* () {
    const sessionId = yield* sessionIdOf(harness)
    const handedToReview = yield* Effect.fromOption(
      Arr.findFirst(
        yield* eventsWhere(harness, Schema.is(HandoffApproved)),
        (it) => it.toRole === Roles.Reviewer,
      ),
    )
    const kept = yield* Effect.fromOption(
      Arr.head(yield* eventsWhere(harness, Schema.is(SnapshotKept))),
    )
    const target = new BackUpToAttempt({ opId: review.opId })
    yield* append(harness, [
      new BackUpRequested({
        sessionId,
        target,
        tree: handedToReview.tree,
        excludeDigest: kept.excludeDigest,
        keepCount: false,
        note: "Back to the first review.",
      }),
      new BackedUp({ sessionId, target }),
    ])
  })

const correctedAgainAfterBackUp = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness, supersededEdit, { waive: true })
    const firstFindings = readFileSync(findingsFileOf(harness), "utf8")
    const otherFindings = otherFindingsOf(firstFindings)
    expect(firstFindings).not.toBe(otherFindings)
    yield* reviewed(harness)
    const firstReview = yield* Effect.fromOption(
      Arr.head(yield* launchedAs(harness, Roles.Reviewer)),
    )
    yield* backedUpTo(harness, firstReview)
    writeFileSync(`${harness.worktree.path}/greeting.txt`, implementedGreeting)
    writeFileSync(findingsFileOf(harness), otherFindings)
    yield* correctedFrom(harness, findingsFileOf(harness), correctorEdit, {
      waive: true,
    })

    const corrections = yield* launchedAs(harness, Roles.Corrector)
    expect(Arr.map(corrections, (intent) => intent.step.round)).toEqual([1, 1])

    const handoffs = Arr.filter(
      yield* eventsWhere(harness, Schema.is(HandoffApproved)),
      (handoff) => handoff.toRole === Roles.Corrector,
    )
    expect(Arr.map(handoffs, (handoff) => handoff.fromOpId)).toEqual([
      firstReview.opId,
      firstReview.opId,
    ])
    const hashes = Arr.getSomes(
      Arr.map(handoffs, (handoff) => handoff.findingsSha256),
    )
    expect(hashes).toHaveLength(2)
    expect(Arr.dedupe(hashes)).toHaveLength(2)
    const sessionId = yield* sessionIdOf(harness)
    const { stateDir } = harness.context.settings
    Arr.forEach(hashes, (sha256) => {
      expect(
        sha256Of(
          readFileSync(
            findingsCopyPath(stateDir, sessionId, firstReview.opId, sha256),
          ),
        ),
      ).toBe(sha256)
    })
    const copies = Arr.map(hashes, (sha256) =>
      readFileSync(
        findingsCopyPath(stateDir, sessionId, firstReview.opId, sha256),
        "utf8",
      ),
    )
    expect(copies).toEqual([firstFindings, otherFindings])

    const secondBrief = yield* briefOf(
      harness,
      yield* Effect.fromOption(Arr.get(corrections, 1)),
    )
    expect(secondBrief).toContain(implementerHandoff)
    expect(secondBrief).not.toContain(supersededHandoff)
  })

/**
 * The text of attempt `intent`'s recorded brief, read from the path its
 * `BriefRecorded` names.
 */
const briefOf = (harness: Harness, intent: Intended) =>
  Effect.map(
    Effect.flatMap(eventsWhere(harness, Schema.is(BriefRecorded)), (briefs) =>
      Effect.fromOption(
        Arr.findFirst(briefs, (brief) => brief.opId === intent.opId),
      ),
    ),
    (brief) => readFileSync(brief.briefPath, "utf8"),
  )

describe("a correction launched after a back-up", () => {
  it.effect(
    "records the round the corrections counted give, and keeps each " +
      "correction's findings under its own path",
    () => withHarness({ repository: true }, correctedAgainAfterBackUp),
    repositoryHarnessMillis,
  )
})
