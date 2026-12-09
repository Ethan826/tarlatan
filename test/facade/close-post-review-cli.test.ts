// What `session close --finished` prints through the CLI's `main` over the
// production composition (dogfood-25 owner ruling 6; finding F6 of review
// mxdgizrc-u04zr5): stdout holds exactly one JSON document, the
// `SessionClosed` encoding with one more key at its end,
// `postReviewChanges`, each change's `opId`, `by`, `note`, `paths` and
// `patchDigest` in this order. A change logged before the review is left
// out. A session as dogfood-24 left it, opened with `PolicyRecorded`,
// reviewed and closed with no change logged, prints an empty list: this
// release adds no event to open, implement or review, so its log holds
// the events that release wrote.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { writeFileSync } from "node:fs"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { PolicyRecorded } from "../../src/domain/client-events.ts"
import { sessionRecordFormat } from "../../src/domain/log-format.ts"
import { ReviewChecked } from "../../src/domain/session-events.ts"
import { Attestations, CloseKinds } from "../../src/domain/session.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { withHome } from "../program/production-harness-home.ts"
import { loggedEvents } from "../program/production-harness-ledger.ts"
import {
  type Layout,
  withLayout,
} from "../program/production-harness-layout.ts"
import {
  cli,
  openedSession,
  succeeded,
} from "../program/production-harness-run.ts"
import { versionOf } from "../runtime/store-version-fixtures.ts"
import { changeRun, openedSessionId } from "./change-facade-fixtures.ts"

/** The close's note. */
const closeNote = "done"

/** Writes `text` to `note.txt` in the supervisor worktree, then logs it. */
const editLogged = (layout: Layout, text: string, note: string) =>
  Effect.suspend(() => {
    writeFileSync(`${layout.supervisor}/note.txt`, text)
    return succeededChange(layout, note)
  })

/** `tl change` through the CLI, which must exit 0 with nothing on stderr. */
const succeededChange = (layout: Layout, note: string) =>
  Effect.map(changeRun(layout, note), (run) => {
    expect([run.status, run.err]).toEqual([0, []])
  })

/**
 * Opens a session, implements, runs `before`, and passes Codex's whole
 * first review, which is the gate client's (the default policy).
 */
const reviewedSession = <E>(layout: Layout, before: Effect.Effect<void, E>) =>
  Effect.gen(function* () {
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"])
    yield* before
    yield* succeeded(
      layout,
      ["review", "--waive", "--attest"],
      withHome(layout),
    )
  })

/** `session close --finished --attest --note done` through the CLI. */
const closeRun = (layout: Layout) =>
  cli(layout, [
    "session",
    "close",
    "--finished",
    "--attest",
    "--note",
    closeNote,
  ])

/** One change as close prints it, its paths given. */
const shown = (
  change: ChangeRecorded,
  status: (typeof PathChangeStatuses)[keyof typeof PathChangeStatuses],
) => ({
  opId: change.opId,
  by: ChangeAuthors.Owner,
  note: change.note,
  paths: [{ path: "note.txt", status }],
  patchDigest: change.patchDigest,
})

/** The close's one document, laid out as the CLI prints JSON. */
const closeDocument = (
  sessionId: string,
  postReviewChanges: ReadonlyArray<unknown>,
) =>
  JSON.stringify(
    {
      _tag: "SessionClosed",
      sessionId,
      how: CloseKinds.Finished,
      note: closeNote,
      attests: Attestations.QuiescenceAndInspection,
      postReviewChanges,
    },
    null,
    2,
  )

const twoAfterOneBefore = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* reviewedSession(
        layout,
        editLogged(layout, "Before the review.\n", "Before the review."),
      )
      yield* editLogged(layout, "First after.\n", "First after.")
      yield* editLogged(layout, "Second after.\n", "Second after.")
      const changes = Arr.filter(
        yield* loggedEvents(layout),
        Schema.is(ChangeRecorded),
      )
      expect(Arr.map(changes, (change) => change.note)).toEqual([
        "Before the review.",
        "First after.",
        "Second after.",
      ])
      const [, first, second] = changes
      const sessionId = yield* openedSessionId(layout)
      const run = yield* closeRun(layout)
      expect([run.status, run.err]).toEqual([0, []])
      expect(run.out).toEqual([
        closeDocument(sessionId, [
          shown(first ?? expect.unreachable(), PathChangeStatuses.Modified),
          shown(second ?? expect.unreachable(), PathChangeStatuses.Modified),
        ]),
      ])
    }),
  )

const dogfood24Session = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* reviewedSession(layout, Effect.void)
      const events = yield* loggedEvents(layout)
      expect(Arr.filter(events, Schema.is(PolicyRecorded))).toHaveLength(1)
      expect(Arr.filter(events, Schema.is(ChangeRecorded))).toEqual([])
      expect(Arr.filter(events, Schema.is(ReviewChecked))).toEqual([])
      expect(yield* versionOf(`${layout.state}/log.sqlite`)).toBe(
        sessionRecordFormat,
      )
      const sessionId = yield* openedSessionId(layout)
      const run = yield* closeRun(layout)
      expect([run.status, run.err]).toEqual([0, []])
      expect(run.out).toEqual([closeDocument(sessionId, [])])
    }),
  )

describe("close --finished through the CLI (dogfood-25 owner ruling 6)", () => {
  it.effect(
    "prints one document listing the two post-review changes, not the one " +
      "before",
    twoAfterOneBefore,
    endToEndMillis,
  )
  it.effect(
    "prints an empty list for a session as dogfood-24 left it",
    dogfood24Session,
    endToEndMillis,
  )
})
