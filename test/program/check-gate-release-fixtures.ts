// The logs of sessions open when slice G lands (dogfood-27 ruling 4): the
// harness's session moved into a store of its own, either as a build
// before format 5 wrote it, its format-5 events (`PolicyRecorded`,
// `ReviewScoped`, `ClientChosen`) left out and the store at version 4, or
// as the slice F build wrote it, at version 5. The harness then runs over
// that store, everything else shared.
import { Array as Arr, Effect, Schema } from "effect"
import {
  ClientChosen,
  PolicyRecorded,
  ReviewScoped,
} from "../../src/domain/client-events.ts"
import { LogPosition } from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { setVersion, versionOf } from "../runtime/store-version-fixtures.ts"
import { eventsOf } from "./session-harness.ts"
import { busyMillis } from "./session-harness-constants.ts"
import { type Harness } from "./session-harness-types.ts"

/** The events a build before format 5 never appends. */
const formatFive = Schema.is(
  Schema.Union([PolicyRecorded, ReviewScoped, ClientChosen]),
)

/** A store a session was moved into, and the harness over it. */
export interface MovedStore {
  readonly path: string
  readonly harness: Harness
}

/**
 * The harness's log moved into a new store at `version`, with the events
 * `kept` keeps, in one batch; the harness over it.
 */
const movedAt = (
  harness: Harness,
  version: number,
  kept: (event: ProjectEvent) => boolean,
) =>
  Effect.gen(function* () {
    const path = `${harness.dir}/moved-${String(version)}.sqlite`
    const events = Arr.filter(yield* eventsOf(harness), kept)
    const log = yield* openProjectLog(path, busyMillis)
    yield* log.append(LogPosition.make(0), events)
    yield* setVersion(path, version)
    const moved: Harness = {
      ...harness,
      context: {
        ...harness.context,
        capabilities: { ...harness.context.capabilities, log },
      },
      status: {
        ...harness.status,
        capabilities: { ...harness.status.capabilities, log },
      },
    }
    return { path, harness: moved } satisfies MovedStore
  })

/** The session as a build before format 5 wrote it, at version 4. */
export const atVersionFour = (harness: Harness) =>
  movedAt(harness, 4, (event) => !formatFive(event))

/** The session as the slice F build wrote it, at version 5. */
export const atVersionFive = (harness: Harness) =>
  movedAt(harness, 5, () => true)

/** The store's version and its log's length now. */
export const storeNow = (store: MovedStore) =>
  Effect.gen(function* () {
    return {
      version: yield* versionOf(store.path),
      events: Arr.length(yield* eventsOf(store.harness)),
    }
  })
