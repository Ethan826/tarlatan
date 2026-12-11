// Dogfood-37 ruling 1 and the "Unchanged" row through Program over a real
// repository, on the replay with a window change as well
// (window-briefs-scenarios.ts's `replayLogged`): the owner logs a change
// before review 1 and another after it, on a snapshot other than the
// reviewed tree. The correction's `ReviewChecked.changes` holds exactly
// the window's op. On the replay's log as v0.3.6 recorded it (stored in
// the 0.3.6 golden, window-briefs-golden.ts), this build's fold and
// encoding, read twice, give v0.3.6's encoded state, with the open
// session's keys equal both ways (correction F4). This run's own log,
// folded and encoded the same way, has exactly v0.3.6's fold keys, both
// ways and in order (R3: fold keys against fold keys; `status` adds
// `checks` outside the fold). `status`'s encoded state of this run, read
// twice, is the same both times, each read is the state v0.3.6's `status`
// printed for the same replay and configuration (stored in the golden,
// numbered with the log as the golden numbers it; gate F1), and its
// `postReviewChanges` is the window alone. `close --finished` prints only
// the change logged after the last review. Counterexamples: a new or a
// missing `OpenSession` key; a different fold of the same log; a `status`
// projection that drops or changes a field (its `checks`, say);
// `postReviewChanges` or `ReviewChecked.changes` gaining an earlier
// change. Regression guards: they pass at the base as written, with no
// stub, once the coordinator has written the golden with its status.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { ChangeRecorded, ReviewChecked } from "../../src/domain/events.ts"
import { printed } from "../../src/facade/cli-print.ts"
import { FinishedClose } from "../../src/program/close-batch.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { changed } from "./change-steps.ts"
import { written } from "./change-real-fixtures.ts"
import { lastChangeAfter } from "./earlier-changes-steps.ts"
import { eventsWhere, finished, reviewed } from "./handoff-steps.ts"
import { encodedState } from "./schedule-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { goldenReplay } from "./window-briefs-golden.ts"
import {
  encodedFoldOf,
  openKeysOf,
  statusesNumbered,
  storedReplayCompared,
} from "./window-briefs-replay.ts"
import { replayLogged } from "./window-briefs-scenarios.ts"

/** The operations of a list of shown changes. */
const Shown = Schema.Array(Schema.Struct({ opId: Schema.String }))

/** The encoded state's open session: its keys and its shown changes. */
const EncodedSession = Schema.Struct({
  session: Schema.Record(Schema.String, Schema.Unknown),
})

const decodeSession = Schema.decodeUnknownEffect(EncodedSession)

const decodeShown = Schema.decodeUnknownEffect(Shown)

/** `close --finished`'s printed document, as far as its changes. */
const ClosePrinted = Schema.fromJsonString(
  Schema.Struct({ postReviewChanges: Shown }),
)

/** Logs a new file `name` with `tl change`; the change recorded. */
const loggedFile = (harness: Harness, name: string) =>
  Effect.suspend(() => {
    written(harness, name, `${name}\n`)
    return lastChangeAfter(harness, changed(harness))
  })

/** `status`'s encoded state and its open session's shown operations. */
const sessionRead = (harness: Harness) =>
  Effect.gen(function* () {
    const state = yield* encodedState(harness)
    const { session } = yield* decodeSession(state)
    const shown = yield* decodeShown(session.postReviewChanges)
    return { state, shown: Arr.map(shown, (change) => change.opId) }
  })

/**
 * This build's fold of v0.3.6's recorded replay log, beside its state;
 * the fold's open-session keys and v0.3.6's `status` state for the
 * replay, which the golden must hold (gate F1).
 */
const storedFoldMatches = Effect.gen(function* () {
  const stored = goldenReplay()
  expect(Option.isSome(stored)).toBe(true)
  const replay = yield* Effect.fromOption(stored)
  const compared = yield* storedReplayCompared(replay)
  expect(compared.reads).toEqual([replay.state, replay.state])
  expect(compared.storedKeys).not.toEqual([])
  expect(compared.missing).toEqual([])
  expect(compared.added).toEqual([])
  expect(compared.keysOrdered).toEqual(compared.storedKeys)
  const status = Option.fromNullishOr(replay.status)
  expect(Option.isSome(status)).toBe(true)
  return {
    keys036: compared.storedKeys,
    status036: yield* Effect.fromOption(status),
  }
})

const unchanged = (harness: Harness) =>
  Effect.gen(function* () {
    const { keys036, status036 } = yield* storedFoldMatches
    const sessionId = yield* replayLogged(harness)
    const changes = yield* eventsWhere(harness, Schema.is(ChangeRecorded))
    const window = yield* Effect.fromOption(Arr.last(changes))
    expect(Arr.length(changes)).toBe(2)
    const checked = yield* eventsWhere(harness, Schema.is(ReviewChecked))
    expect(Arr.map(checked, (event) => event.changes)).toEqual([
      Option.some([window.opId]),
    ])
    const ownKeys = openKeysOf(encodedFoldOf(yield* eventsOf(harness)))
    const first = yield* sessionRead(harness)
    const second = yield* sessionRead(harness)
    expect(second.state).toEqual(first.state)
    const reads = [JSON.stringify(first.state), JSON.stringify(second.state)]
    expect(yield* statusesNumbered(harness, sessionId, reads)).toEqual([
      status036,
      status036,
    ])
    expect(Arr.difference(ownKeys, keys036)).toEqual([])
    expect(Arr.difference(keys036, ownKeys)).toEqual([])
    expect(ownKeys).toEqual(keys036)
    expect(first.shown).toEqual([window.opId])
    yield* reviewed(harness, codexReviewClean)
    const last = yield* loggedFile(harness, "last.md")
    const text = yield* printed(FinishedClose, finished(harness))
    const closed = yield* Schema.decodeUnknownEffect(ClosePrinted)(text)
    expect(Arr.map(closed.postReviewChanges, (each) => each.opId)).toEqual([
      last.opId,
    ])
  })

describe("nothing else changes where a change is earlier (dogfood-37)", () => {
  it.effect(
    "ReviewChecked, status and close keep the window",
    () => withHarness({ repository: true }, unchanged),
    repositoryHarnessMillis,
  )
})
