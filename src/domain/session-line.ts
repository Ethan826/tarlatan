// The session's line of attempts and the report of it, apart from
// session-state.ts because it is the fold's second view of the same log.
import { Schema } from "effect"
import { Client } from "./clients.ts"
import { OpId, WaiverId } from "./ids.ts"

/** The waiver armed for each provider, if any (design "Waivers"). */
export const ArmedWaivers = Schema.Record(Client, Schema.Option(WaiverId))
/**
 * The attempt is on the session's current line (v0.2.0 design, "The session's
 * line").
 */
export class OnCurrentLine extends Schema.TaggedClass<OnCurrentLine>()(
  "OnCurrentLine",
  {},
) {}

/**
 * The attempt finished and is off the current line: a back-up superseded it.
 */
export class Superseded extends Schema.TaggedClass<Superseded>()(
  "Superseded",
  {},
) {}

/** `StepRetried` withdrew the attempt; it is on no line. */
export class Withdrawn extends Schema.TaggedClass<Withdrawn>()(
  "Withdrawn",
  {},
) {}

/**
 * The attempt has not finished and is not withdrawn: it runs, or the owner
 * ended it.
 */
export class Unfinished extends Schema.TaggedClass<Unfinished>()(
  "Unfinished",
  {},
) {}

/** Where an attempt stands on the session's line; see the members. */
export const LineStanding = Schema.Union([
  OnCurrentLine,
  Superseded,
  Withdrawn,
  Unfinished,
])
/** Where an attempt stands; see {@link LineStanding}. */
export type LineStanding = typeof LineStanding.Type

/**
 * One attempt as status shows the line (dogfood-8b, "Status"): its
 * operation, its parent (none for the open) and where it stands.
 */
export const LineEntry = Schema.Struct({
  opId: OpId,
  parent: Schema.Option(OpId),
  standing: LineStanding,
})
/** One attempt on the line; see {@link LineEntry}. */
export type LineEntry = typeof LineEntry.Type

/**
 * The open session's line as status shows it (dogfood-8b, "Status"): the
 * position (none for the open), every attempt in log order with its
 * parent and standing, and the corrections counted beside the limit.
 */
export const LineReport = Schema.Struct({
  position: Schema.Option(OpId),
  attempts: Schema.Array(LineEntry),
  corrections: Schema.Int,
  limit: Schema.Int,
})
/** The line as status shows it; see {@link LineReport}. */
export type LineReport = typeof LineReport.Type

/** The armed waivers; see {@link ArmedWaivers}. */
export type ArmedWaivers = typeof ArmedWaivers.Type
