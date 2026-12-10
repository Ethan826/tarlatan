// A fixed 0.3.4 log text holding one check, and its decoder (dogfood-35,
// task review F4 and F5). Imports only modules that exist at v0.3.4
// (`4e66704`), so the log regression guards that use it load on the base.
import { Result, Schema } from "effect"
import { ProjectEvent } from "../../src/domain/project-event.ts"

/** Decodes a log's text as the log does. */
export const decodeLog = Schema.decodeUnknownResult(
  Schema.fromJsonString(Schema.Array(ProjectEvent)),
)

/** Encodes events as the log does. */
export const encodeLog = Schema.encodeUnknownResult(
  Schema.fromJsonString(Schema.Array(ProjectEvent)),
)

/** A serialized `CheckEnded` of op `ck-1` with the outcome given as JSON. */
export const endText = (outcome: string) =>
  `[{"_tag":"CheckEnded","opId":"ck-1","outcome":${outcome}}]`

/**
 * Check `ck-1` as 0.3.4 appends one whose command passed its limit: its
 * intent, the command's record with `ending` (as JSON) and its end.
 */
export const logOf = (ending: string) =>
  "[" +
  '{"_tag":"CheckIntended","sessionId":"s-1","opId":"ck-1",' +
  `"tree":"${"b".repeat(40)}","commands":[{"name":"verify",` +
  '"argv":["bun","run","verify"],"timeoutSeconds":7200,' +
  '"stopOnFailure":false}],"again":false},' +
  '{"_tag":"CheckCommandRecorded","opId":"ck-1","index":0,' +
  `"name":"verify","argv":["bun","run","verify"],"ending":${ending},` +
  '"durationMs":7200000},' +
  '{"_tag":"CheckEnded","opId":"ck-1","outcome":{"_tag":"Failed"}}' +
  "]"

/** The fixture of a command that timed out. */
export const timedOutLog = logOf('{"_tag":"TimedOut"}')

/** The fixture of a command that exited 1. */
export const exitedLog = logOf('{"_tag":"Exited","code":1}')

/** A JSON text's value. */
export const parsedJson = (text: string): unknown => JSON.parse(text)

/** The events of a log's text, none when it does not decode. */
export const eventsOf = (text: string): ReadonlyArray<ProjectEvent> =>
  Result.getOrElse(decodeLog(text), () => [])
