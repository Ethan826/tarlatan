// The replay's recorded log and its state for dogfood-37's "Unchanged" row
// (correction F4): the state `status` reads is the fold of the log,
// encoded as `status` prints it. When generating, in a checkout of v0.3.6,
// the golden stores the replay's log as v0.3.6 recorded it and v0.3.6's
// encoded fold of that log (window-briefs-golden.ts). Every build then
// decodes that same stored log, folds and encodes it with its own code
// and compares the result with the stored state. The golden also stores
// the state v0.3.6's `status` printed after the replay (gate F1), against
// which the "Unchanged" test compares this build's live `status` reads of
// its own replay, numbered the same way. Uses only harness and source APIs
// v0.3.6 has.
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import { SessionState } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  decodeEvent,
  encodeEvent,
} from "../../src/runtime/project-log-codec.ts"
import {
  numberedTexts,
  opsNumbered,
  type StoredReplay,
} from "./window-briefs-golden.ts"
import { encodedState } from "./schedule-steps.ts"
import { eventsOf } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"

/** The fold's state of `events`, encoded as `status` prints it, as JSON. */
export const encodedFoldOf = (events: ReadonlyArray<ProjectEvent>) =>
  JSON.stringify(
    Result.getOrElse(
      Schema.encodeUnknownResult(Schema.toCodecJson(SessionState))(
        foldSession(events).state,
      ),
      () => ({}),
    ),
  )

/** `status`'s encoded state for `harness` now, as JSON text. */
export const statusText = (harness: Harness) =>
  Effect.map(encodedState(harness), (state) => JSON.stringify(state))

/**
 * `harness`'s log, each event's body as the log writes it, the encoded
 * fold of those events and `statuses` (each a `status` state as JSON
 * text), all numbered together (`numberedTexts`), so a name in the state
 * or a status has the number it has in the log; each status also has its
 * operation ids numbered in log order (`opsNumbered`), so that it does
 * not depend on the ids a run drew.
 */
const numberedReplay = (
  harness: Harness,
  sessionId: string,
  statuses: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const events = yield* eventsOf(harness)
    const bodies = yield* Effect.forEach(events, encodeEvent)
    const count = Arr.length(bodies)
    const texts = numberedTexts(
      [...bodies, encodedFoldOf(events), ...statuses],
      harness,
      sessionId,
    )
    return {
      log: Arr.take(texts, count),
      state: Option.getOrElse(Arr.get(texts, count), () => ""),
      statuses: Arr.map(Arr.drop(texts, count + 1), (text) =>
        opsNumbered(text, events),
      ),
    }
  })

/**
 * The replay `harness` recorded, as the golden stores it: its log, the
 * encoded fold of the log and `status`'s state, numbered together
 * (`numberedReplay`).
 */
export const recordedReplay = (harness: Harness, sessionId: string) =>
  Effect.gen(function* () {
    const status = yield* statusText(harness)
    const numbered = yield* numberedReplay(harness, sessionId, [status])
    return {
      log: numbered.log,
      state: numbered.state,
      status: Option.getOrElse(Arr.head(numbered.statuses), () => ""),
    } satisfies StoredReplay
  })

/**
 * `statuses` (`status` states read from `harness`, as JSON text),
 * numbered with `harness`'s log as {@link recordedReplay} numbers the
 * stored status, so each compares with it.
 */
export const statusesNumbered = (
  harness: Harness,
  sessionId: string,
  statuses: ReadonlyArray<string>,
) =>
  Effect.map(
    numberedReplay(harness, sessionId, statuses),
    (numbered) => numbered.statuses,
  )

/** The stored log, decoded, folded and encoded by this build. */
export const foldedStored = (replay: StoredReplay) =>
  Effect.map(Effect.forEach(replay.log, decodeEvent), encodedFoldOf)

/** An encoded state's open session, as far as its keys. */
const EncodedOpen = Schema.fromJsonString(
  Schema.Struct({ session: Schema.Record(Schema.String, Schema.Unknown) }),
)

/**
 * The keys of the open session in the encoded state `state` (JSON text),
 * in order; none when it has no open session.
 */
export const openKeysOf = (state: string): ReadonlyArray<string> =>
  Option.getOrElse(
    Option.map(Schema.decodeUnknownOption(EncodedOpen)(state), (open) =>
      Object.keys(open.session),
    ),
    () => [],
  )

/**
 * The comparisons of the "Unchanged" row on the stored replay: this
 * build's two reads of the stored log, each beside the stored state, and
 * the open session's keys each way: the stored keys this build lacks and
 * the keys this build adds.
 */
export const storedReplayCompared = (replay: StoredReplay) =>
  Effect.gen(function* () {
    const first = yield* foldedStored(replay)
    const second = yield* foldedStored(replay)
    const stored = openKeysOf(replay.state)
    const built = openKeysOf(first)
    return {
      reads: [first, second],
      storedKeys: stored,
      keysOrdered: built,
      missing: Arr.difference(stored, built),
      added: Arr.difference(built, stored),
    }
  })
