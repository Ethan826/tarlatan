// The assisted session (plan "Assisted cycle", slices A1 and A2): its
// identifiers, the ways a session closes, the owner's attestation, the
// recorded worktree identity, the commands the owner gives and a
// back-up's target, which the command and the events share. A session
// is one bounded task driven by owner commands; every handoff waits for
// one. The session's states are in session-state.ts, its log events in
// session-events.ts.
import { Effect, Option, Record, Schema } from "effect"
import { EditingClient } from "./client-policy.ts"
import { Client } from "./clients.ts"
import { GrantId, OpId } from "./ids.ts"
import { ReviewScope } from "./review-scope.ts"
import {
  AddRuling,
  Overrule,
  GrantRounds,
  Retry,
  BackUp,
  TaskReview,
  AddTaskRuling,
  LogChange,
  RunCheck,
  WaiveCheck,
} from "./session-commands.ts"

// A short slug, as in ids.ts: letters, digits, dot, underscore and
// hyphen, 1 to 64 characters, the first a letter or digit.
const slug = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
)

/** An absolute path: text starting with `/`, so never empty. */
const absolutePath = Schema.String.check(Schema.isStartingWith("/"))

/** An absent flag: the default of an optional field of a command. */
const absent = Effect.succeed(Option.none())

// The optional flags dogfood-24 added to `session open`, `implement` and
// `correct` encode as optional keys: a flag not given leaves its key out,
// so a flagless command encodes as before the flags existed, `next
// --json`'s `{"_tag":"Implement"}` included, and such output still decodes
// (dogfood-24 owner rulings 14 and 17).

/** An optional client flag of a command: none by default, no key if none. */
const clientFlag = Schema.OptionFromOptionalKey(Client).pipe(
  Schema.withConstructorDefault(absent),
)

/** An optional editing-role client flag, encoded as {@link clientFlag}. */
const editingFlag = Schema.OptionFromOptionalKey(EditingClient).pipe(
  Schema.withConstructorDefault(absent),
)

/** An optional scope flag, encoded as {@link clientFlag}. */
const scopeFlag = Schema.OptionFromOptionalKey(ReviewScope).pipe(
  Schema.withConstructorDefault(absent),
)

/** An optional text flag, such as a reason, encoded as {@link clientFlag}. */
const textFlag = Schema.OptionFromOptionalKey(Schema.String).pipe(
  Schema.withConstructorDefault(absent),
)

/** Identifies an assisted session. A slug of 1 to 64 characters. */
export const SessionId = slug.pipe(Schema.brand("SessionId"))
/** A session id; see {@link SessionId}. */
export type SessionId = typeof SessionId.Type

/**
 * Identifies one owner-approved handoff between attempts. A slug of 1 to
 * 64 characters; the plan's events do not carry it yet, so it names a
 * handoff's files at most.
 */
export const HandoffId = slug.pipe(Schema.brand("HandoffId"))
/** A handoff id; see {@link HandoffId}. */
export type HandoffId = typeof HandoffId.Type

/** A SHA-256 digest in lowercase hexadecimal: 64 digits. */
export const Sha256 = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{64}$/),
).pipe(Schema.brand("Sha256"))
/** A SHA-256 digest; see {@link Sha256}. */
export type Sha256 = typeof Sha256.Type

/**
 * How a session closes (plan "Close rules"): `finished` after a usable
 * review with no changes requested, attested, on the reviewed tree;
 * `abandoned` with no incomplete attempt; `interrupted` once the owner
 * attested the end of every incomplete attempt; `unconverged` (v0.2.0
 * design, "The correction limit", the design's `notConverged`) when a
 * review that asked for changes awaits its handoff, not every one of its
 * recorded findings is overruled, and the session's corrections reached
 * its limit.
 */
export const CloseKinds = {
  Finished: "finished",
  Abandoned: "abandoned",
  Interrupted: "interrupted",
  Unconverged: "unconverged",
} as const
/** Schema for a close kind, one of {@link CloseKinds}. */
export const CloseKind = Schema.Literals(Record.values(CloseKinds))
/** A close kind, one of the values of {@link CloseKinds}. */
export type CloseKind = typeof CloseKind.Type

/**
 * What the owner's `--attest` asserts (plan "Quiescence, inspection and
 * snapshots", decision P12): one value covering both that no process of
 * a preceding attempt still runs and that the protected inputs were
 * inspected since the last attempt.
 */
export const Attestations = {
  QuiescenceAndInspection: "quiescence-and-inspection",
} as const
/** Schema for an attestation, one of {@link Attestations}. */
export const Attestation = Schema.Literals(Record.values(Attestations))
/** An attestation, one of the values of {@link Attestations}. */
export type Attestation = typeof Attestation.Type

/**
 * The git identity recorded for the supervisor worktree (plan B11d): its
 * top level, its own git directory and the repository's common
 * directory, each an absolute path (decoding refuses any other). The fields
 * match Runtime's `RecordedGitIdentity` and `WorktreeCreated`, so a record
 * passes as it is; Domain defines its own schema because it imports no Runtime.
 */
export const RecordedGitIdentity = Schema.Struct({
  path: absolutePath,
  gitDir: absolutePath,
  commonDir: absolutePath,
})
/** A recorded git identity; see {@link RecordedGitIdentity}. */
export type RecordedGitIdentity = typeof RecordedGitIdentity.Type

/** `status`: shows the session; never takes the lock, never writes. */
export class Status extends Schema.TaggedClass<Status>()("Status", {}) {}
/**
 * `session open [--implementer <c>] [--corrector <c>] [--reviewer <c>]
 * [--first-reviewer <c>] [--between-reviewer <c>] [--gate-reviewer <c>]
 * [--between-scope <s>]`: opens a session for a task (client selection
 * design, "Session"; dogfood-24 owner ruling 4). Each flag is optional and
 * none by default, and overrides the configuration's setting for this
 * session. An editing role takes only Claude: the facade refuses Codex
 * there, and `--reviewer` with any of the three reviewer flags.
 */
export class SessionOpen extends Schema.TaggedClass<SessionOpen>()(
  "SessionOpen",
  {
    implementer: editingFlag,
    corrector: editingFlag,
    reviewer: clientFlag,
    firstReviewer: clientFlag,
    betweenReviewer: clientFlag,
    gateReviewer: clientFlag,
    betweenScope: scopeFlag,
  },
) {}
/**
 * `implement [--client <client>] [--reason <text>]`: launches the
 * implementer, the session's first attempt (dogfood-24 owner ruling 7).
 * The policy's implementer is scheduled; either client may implement
 * (Codex editing). A `--client` other than the scheduled one is a
 * departure, which needs `reason`, and a reason with no departure is
 * refused. Both none by default.
 */
export class Implement extends Schema.TaggedClass<Implement>()("Implement", {
  client: clientFlag,
  reason: textFlag,
}) {}
/**
 * `review [--client <client>] [--scope <scope>] [--reason <text>]`:
 * launches the reviewer on the attested current candidate (client
 * selection design, "Launch"; dogfood-23 owner ruling 4). Each flag is
 * optional and none by default: a client or scope given and different
 * from the schedule is a departure, which needs `reason`, and a reason
 * with no departure is refused. The facade decodes `reason` as a
 * `ChangeNote` (change-events.ts) before it builds the command; Domain
 * types it as text here because change-events.ts imports this module.
 */
export class Review extends Schema.TaggedClass<Review>()("Review", {
  client: Schema.Option(Client).pipe(Schema.withConstructorDefault(absent)),
  scope: Schema.Option(ReviewScope).pipe(Schema.withConstructorDefault(absent)),
  reason: Schema.Option(Schema.String).pipe(
    Schema.withConstructorDefault(absent),
  ),
}) {}
/**
 * `correct [--client <client>] [--reason <text>]`: launches the corrector
 * with the owner's findings file; the flags as for {@link Implement}, the
 * policy's corrector scheduled (dogfood-24 owner ruling 7).
 */
export class Correct extends Schema.TaggedClass<Correct>()("Correct", {
  client: clientFlag,
  reason: textFlag,
}) {}
/**
 * `reject`: refuses the awaiting handoff; only `ruling add`, `rounds
 * grant`, `back-up` and `close --abandoned` remain (dogfood-8c: a back-up
 * clears the rejection).
 */
export class Reject extends Schema.TaggedClass<Reject>()("Reject", {}) {}
/**
 * `step-ended`: the owner attests that attempt `opId`, reserved by grant
 * `grantId`, has ended (plan "Settlement for owner-ended steps").
 */
export class StepEnded extends Schema.TaggedClass<StepEnded>()("StepEnded", {
  opId: OpId,
  grantId: GrantId,
}) {}
/**
 * `session close --<how>`: closes the open session. `withoutGate` is
 * `--without-gate`, which only `--finished` takes (dogfood-23 owner ruling
 * 7): it skips the gate rule and is refused when a gate review stands.
 * False by default.
 */
export class SessionClose extends Schema.TaggedClass<SessionClose>()(
  "SessionClose",
  {
    how: CloseKind,
    withoutGate: Schema.Boolean.pipe(
      Schema.withConstructorDefault(Effect.succeed(false)),
    ),
  },
) {}

/** Schema for any owner command of the assisted session. */
export const SessionCommand = Schema.Union([
  Status,
  SessionOpen,
  Implement,
  Review,
  Correct,
  Reject,
  StepEnded,
  SessionClose,
  AddRuling,
  Overrule,
  GrantRounds,
  Retry,
  BackUp,
  TaskReview,
  AddTaskRuling,
  LogChange,
  RunCheck,
  WaiveCheck,
])
/** Any owner command; see {@link SessionCommand}. */
export type SessionCommand = typeof SessionCommand.Type
