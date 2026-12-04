// The project log's mapping of SQLite failures and its row codecs: events
// encoded as JSON text, stored rows and the last position decoded, each
// failure a `ProjectLogError`. The append and the read both use them, so
// they stand apart from the open in project-log.ts.
import { Effect, Schema } from "effect"
import { LogPosition, ProjectLogError } from "../domain/events.ts"
import { ProjectEvent } from "../domain/project-event.ts"
import { isSqliteBusy, sqliteReason } from "./sqlite.ts"

/** The JSON text of one project event. */
const EventJson = Schema.fromJsonString(ProjectEvent)

/** The stored rows of events: a position and the JSON body. */
const StoredEvents = Schema.Array(
  Schema.Struct({ position: LogPosition, body: Schema.String }),
)

/** The row that holds the last position. */
const Last = Schema.Struct({ last: LogPosition })

/** A SQLite failure as the log's error: "project log busy" or its reason. */
export const toError = (error: unknown) =>
  new ProjectLogError({
    reason: isSqliteBusy(error) ? "project log busy" : sqliteReason(error),
  })

/** Runs a synchronous SQLite call, mapping a thrown error. */
export const withDb = <A>(use: () => A) =>
  Effect.try({ try: use, catch: toError })

/** Encodes an event as JSON text, or fails with `ProjectLogError`. */
export const encodeEvent = (event: ProjectEvent) =>
  Effect.mapError(
    Schema.encodeEffect(EventJson)(event),
    schemaFailure("encode"),
  )

/** Decodes an event from JSON text, or fails with `ProjectLogError`. */
export const decodeEvent = (body: string) =>
  Effect.mapError(
    Schema.decodeUnknownEffect(EventJson)(body),
    schemaFailure("decode"),
  )

/** Decodes stored rows, or fails with `ProjectLogError`. */
export const decodeStored = (rows: unknown) =>
  Effect.mapError(
    Schema.decodeUnknownEffect(StoredEvents)(rows),
    schemaFailure("stored"),
  )

/** Decodes the last-position row, or fails with `ProjectLogError`. */
export const decodeLast = (row: unknown) =>
  Effect.mapError(
    Schema.decodeUnknownEffect(Last)(row),
    schemaFailure("position"),
  )

/** Maps a schema issue to a `ProjectLogError` naming its `context`. */
const schemaFailure =
  (context: string) => (issue: { readonly message: string }) =>
    new ProjectLogError({ reason: `${context}: ${issue.message}` })
