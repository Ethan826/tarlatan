// The account of a session's diff (dogfood-40b1): what `tl account` prints,
// built once by Features and rendered by Format as Markdown or encoded as
// JSON from this one structure (ruling 6), with the refusals of its session
// selection (rulings 1 and 7), defined in account-selection.ts and
// re-exported here. The vocabularies are in
// account-vocabularies.ts.
import {
  Array as Arr,
  Effect,
  Option,
  Schema,
  SchemaTransformation,
  String,
} from "effect"
import {
  CandidateUnreadable,
  CorrectionJustified,
  RowJustification,
  ShownFinding,
} from "./account-justification.ts"
import { Landing } from "./account-landing.ts"
import { LedgerEntries } from "./account-ledger.ts"
import {
  AccountRowKind,
  AccountRowKinds,
  SelfCheckResult,
  TransitionKind,
  UnsupportedReason,
} from "./account-vocabularies.ts"
import { LogPosition } from "./events.ts"
import { OpId, Revision } from "./ids.ts"
import { SessionId, Sha256 } from "./session.ts"
import { BackUpTarget } from "./session-commands.ts"
export { NoSessionToAccount, SessionUnknown } from "./account-selection.ts"

/** The mode git prints for the side of a change where the path is absent. */
export const absentMode = "000000"

/** The mode of a gitlink, a submodule's commit (ruling 4: unsupported). */
export const gitlinkMode = "160000"

/**
 * The ids of the empty blob, SHA-1 then SHA-256; a rename from it is never
 * a pairing (ruling 4; design review 2, I5).
 */
export const emptyBlobIds: ReadonlyArray<string> = [
  "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391",
  "473a0f4c3be8a93681a267e3b1e9a7dcda1185436fe141f7749120a303721813",
]

/**
 * What the account cannot see (ruling 6), stated in its header: ignored
 * and excluded files, anything outside the snapshots, and a case-only
 * rename on a case-insensitive file system.
 */
export const accountBlindSpots: ReadonlyArray<string> = [
  "ignored and excluded files are never in a kept tree",
  "anything outside the snapshots is not covered",
  String.ReducerConcat.combineAll([
    "a case-only rename on a case-insensitive file system may not reach ",
    "the tree",
  ]),
]

/**
 * One path's change in one row, as `git diff-tree -r -z --raw --no-abbrev
 * -M` printed it (ruling 4): both paths (equal unless renamed, each the
 * bytes git printed, decoded strictly), both modes (`000000` on an absent
 * side) and both full object ids (all zeros on an absent side).
 */
export const PathTransition = Schema.Struct({
  kind: TransitionKind,
  fromPath: Schema.String,
  toPath: Schema.String,
  fromMode: Schema.String,
  toMode: Schema.String,
  fromId: Schema.String,
  toId: Schema.String,
})
/** One path's change in one row; see {@link PathTransition}. */
export type PathTransition = typeof PathTransition.Type

const accountLinkClass = Schema.TaggedClass<AccountLink>()

/**
 * One link of the chain (ruling 2): of `kind`, produced by the event at
 * `position` (and operation `opId`, for an attempt, a change or a gap
 * before an attempt), from tree `fromTree` to `toTree`, with each path
 * that changed. `round` is a correction's round. A back-up's `position`
 * names its completion, and `backUp` keeps its request's position,
 * target, owner note and keep-count decision.
 */
export class AccountLink extends accountLinkClass("AccountLink", {
  kind: AccountRowKind,
  position: LogPosition,
  opId: Schema.OptionFromOptionalKey(OpId),
  round: Schema.OptionFromOptionalKey(Schema.Int),
  fromTree: Revision,
  toTree: Revision,
  transitions: Schema.Array(PathTransition),
  backUp: Schema.optionalKey(
    Schema.Struct({
      target: BackUpTarget,
      note: Schema.String,
      keepCount: Schema.Boolean,
      requestedAt: LogPosition,
    }),
  ),
}) {}

const excludeRulesChangedClass = Schema.TaggedClass<ExcludeRulesChanged>()

/**
 * The tree kept at `position` was taken under exclude rules whose digest
 * differs from the kept tree's before it (ruling 2).
 */
export class ExcludeRulesChanged extends excludeRulesChangedClass(
  "ExcludeRulesChanged",
  {
    kind: Schema.Literal(AccountRowKinds.ExcludeRules),
    position: LogPosition,
    fromDigest: Sha256,
    toDigest: Sha256,
  },
) {}

/** A row of the account: a link or an exclude-rules change. */
export const AccountRow = Schema.Union([AccountLink, ExcludeRulesChanged])
/** A row of the account; see {@link AccountRow}. */
export type AccountRow = typeof AccountRow.Type

/** The walk stopped at the event at `position` (and operation `opId`). */
export class AtEvent extends Schema.TaggedClass<AtEvent>()("AtEvent", {
  position: LogPosition,
  opId: Schema.OptionFromOptionalKey(OpId),
}) {}

/** The walk stopped at the base-to-final read of the self-check. */
export class AtSelfCheck extends Schema.TaggedClass<AtSelfCheck>()(
  "AtSelfCheck",
  {},
) {}

/**
 * The row that stopped the walk (ruling 3): why, where, and what git or the
 * log said.
 */
export class Unsupported extends Schema.TaggedClass<Unsupported>()(
  "Unsupported",
  {
    reason: UnsupportedReason,
    where: Schema.Union([AtEvent, AtSelfCheck]),
    detail: Schema.String,
  },
) {}

/** One change of a path: the index of its row and the change. */
export const PathEntry = Schema.Struct({
  row: Schema.Int,
  transition: PathTransition,
})
/** One change of a path; see {@link PathEntry}. */
export type PathEntry = typeof PathEntry.Type

/** A path and each row that changed it, in row order. */
export const PathHistory = Schema.Struct({
  path: Schema.String,
  entries: Schema.Array(PathEntry),
})
/** A path's history; see {@link PathHistory}. */
export type PathHistory = typeof PathHistory.Type

/**
 * What a header field not known before the walk stopped prints as (ruling
 * 7), in Markdown and in JSON alike.
 */
export const unknownField = "unknown"

/**
 * The final tree, none when the walk stopped, encoded as the tree's id or
 * as {@link unknownField}, so JSON always holds the field (review
 * mxml0ey0-tof2hb F7).
 */
const FinalTree = Schema.String.pipe(
  Schema.decodeTo(
    Schema.Option(Revision),
    SchemaTransformation.transform({
      decode: (value: string): Option.Option<string> =>
        value === unknownField ? Option.none() : Option.some(value),
      encode: (tree: Option.Option<string>): string =>
        Option.getOrElse(tree, () => unknownField),
    }),
  ),
)

/**
 * The account of session `sessionId` (rulings 2, 6 and 7): whether it is
 * still open (then the worktree was not compared), its base, the last tree
 * the chain reached (none when the walk stopped), the self-check's result
 * with the paths it found inconsistent, whether the account is complete
 * (the self-check passed and every link was computed), the blind spots,
 * the rows in log order, the row that stopped the walk, and each path with
 * the rows that changed it, ordered by path. Since dogfood-40b2 it also
 * holds what justified each row, in row order, the state directory's
 * candidate copies that could not be read, and the landing's comparison
 * with `--to`; each is empty, or none, until Features adds it, and an
 * incomplete justification or landing leaves the account incomplete.
 * `unchangedCorrections` justifies each correction that changed no path,
 * which has no row, and `namedFindings` shows each recorded finding a
 * logged change names that no contract copy shows (review mxnbusg2-bevhyn
 * F3 and F4). Since dogfood-53, `findings` says what became of every
 * finding the session's reviews raised, in log order, with an entry for a
 * review whose findings cannot be known (account-ledger.ts).
 */
export class Account extends Schema.TaggedClass<Account>()("Account", {
  sessionId: SessionId,
  sessionOpen: Schema.Boolean,
  base: Revision,
  finalTree: FinalTree,
  selfCheck: SelfCheckResult,
  mismatches: Schema.Array(Schema.String),
  complete: Schema.Boolean,
  blindSpots: Schema.Array(Schema.String),
  rows: Schema.Array(AccountRow),
  stop: Schema.OptionFromOptionalKey(Unsupported),
  paths: Schema.Array(PathHistory),
  justifications: Schema.Array(RowJustification).pipe(
    Schema.withConstructorDefault(Effect.succeed(Arr.empty())),
  ),
  copyProblems: Schema.Array(CandidateUnreadable).pipe(
    Schema.withConstructorDefault(Effect.succeed(Arr.empty())),
  ),
  landing: Schema.OptionFromOptionalKey(Landing).pipe(
    Schema.withConstructorDefault(Effect.succeed(Option.none())),
  ),
  unchangedCorrections: Schema.Array(CorrectionJustified).pipe(
    Schema.withConstructorDefault(Effect.succeed(Arr.empty())),
  ),
  namedFindings: Schema.Array(ShownFinding).pipe(
    Schema.withConstructorDefault(Effect.succeed(Arr.empty())),
  ),
  findings: LedgerEntries,
}) {}

/** A git read of one link that did not give its changes, and why. */
export class LinkReadFailed extends Schema.TaggedClass<LinkReadFailed>()(
  "LinkReadFailed",
  { reason: UnsupportedReason, detail: Schema.String },
) {}
