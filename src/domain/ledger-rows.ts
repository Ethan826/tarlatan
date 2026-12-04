// The ledger's rows: what each kind records and the union of them, apart from
// ledger.ts because they are plain data that the store's interface builds on.
import { Record, Schema, Struct } from "effect"
import { Client } from "./clients.ts"
import { GrantCancelCause } from "./grant.ts"
import { GrantId, LedgerSeq, OpId, PeriodSeq, ProjectId } from "./ids.ts"
import { Observation, wholeWindowPercent } from "./observation.ts"
import { Window } from "./window.ts"

const points = Schema.Number.check(Schema.isGreaterThanOrEqualTo(0))

/** Points (percentage points of a window) attributed to one window. */
export const WindowPoints = Schema.Struct({ window: Window, points })
/** Points for one window; see {@link WindowPoints}. */
export type WindowPoints = typeof WindowPoints.Type

/**
 * Why a spend-down ended early: the owner's `spend-down --cancel`, or a
 * loosening spend-down whose period's reset time tarlatan observed passed.
 */
export const SpendDownEndCauses = {
  Owner: "owner",
  ResetPassed: "resetPassed",
} as const

/** Schema for a spend-down end cause, one of {@link SpendDownEndCauses}. */
export const SpendDownEndCause = Schema.Literals(
  Record.values(SpendDownEndCauses),
)
/** A spend-down end cause; see {@link SpendDownEndCauses}. */
export type SpendDownEndCause = typeof SpendDownEndCause.Type
/** Any ledger row; see {@link LedgerRow}. */
export type LedgerRow = typeof LedgerRow.Type
const epochMillis = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const percent = Schema.Number.check(
  Schema.isBetween({ minimum: 0, maximum: wholeWindowPercent }),
)

/** The ledger's record kinds, which are also the row tags. */
export const LedgerRowKinds = {
  Grant: "Grant",
  Charged: "Charged",
  GrantCanceled: "GrantCanceled",
  ReadingRow: "ReadingRow",
  PeriodOpened: "PeriodOpened",
  Reserve: "Reserve",
  Allocation: "Allocation",
  SpendDown: "SpendDown",
  SpendDownCanceled: "SpendDownCanceled",
  Retirement: "Retirement",
  RateUpdated: "RateUpdated",
} as const

/**
 * Settles a grant whose step never launched: an orphan (no `Intended`
 * names it) or a lost compare-and-append race. At most one per grant, and
 * never for a charged grant. A canceled grant counts nothing.
 */
export class GrantCanceled extends Schema.TaggedClass<GrantCanceled>()(
  LedgerRowKinds.GrantCanceled,
  { grantId: GrantId, cause: GrantCancelCause },
) {}

/**
 * A usage reading as stored: an {@link Observation} without its seq, which
 * the ledger assigns when the row is written.
 */
export class ReadingRow extends Schema.TaggedClass<ReadingRow>()(
  LedgerRowKinds.ReadingRow,
  Struct.omit(Observation.fields, ["seq"]),
) {}

/**
 * Ends the spend-down written at `spendDownSeq`, for good: once written,
 * no clock reading brings it back (review finding F5).
 */
export class SpendDownCanceled extends Schema.TaggedClass<SpendDownCanceled>()(
  LedgerRowKinds.SpendDownCanceled,
  {
    provider: Client,
    window: Window,
    spendDownSeq: LedgerSeq,
    cause: SpendDownEndCause,
  },
) {}

/**
 * The owner's `ledger retire`: every grant of the provider window written
 * at or before `throughSeq` stops counting. An attestation, not
 * independently verified evidence (design "Reconciling readings, grants
 * and charges").
 */
export class Retirement extends Schema.TaggedClass<Retirement>()(
  LedgerRowKinds.Retirement,
  { provider: Client, window: Window, throughSeq: LedgerSeq },
) {}

/** A rate-fit update for a provider window (used by rule 2, Task B17). */
export class RateUpdated extends Schema.TaggedClass<RateUpdated>()(
  LedgerRowKinds.RateUpdated,
  {
    provider: Client,
    window: Window,
    pointsPerToken: points,
    pairs: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  },
) {}

/**
 * A reservation made at admission: the launch's estimate per window, for
 * operation `opId` of `project`. It counts until it is canceled or retired
 * (design "Grant lifecycle"; retirement is the owner's, choice 1).
 */
export class Grant extends Schema.TaggedClass<Grant>()(LedgerRowKinds.Grant, {
  grantId: GrantId,
  project: ProjectId,
  opId: OpId,
  provider: Client,
  points: Schema.Array(WindowPoints),
  issuedAt: epochMillis,
}) {}

/**
 * Settles a grant whose step ended, at `endedAt` (wall clock). The amount
 * per window is the grant's estimate: no run report gives an authoritative
 * measurement in the quota's units. At most one per grant, and never for a
 * canceled grant.
 */
export class Charged extends Schema.TaggedClass<Charged>()(
  LedgerRowKinds.Charged,
  {
    grantId: GrantId,
    endedAt: epochMillis,
    points: Schema.Array(WindowPoints),
  },
) {}

/** Records that a reading opened period `periodSeq` of a provider window. */
export class PeriodOpened extends Schema.TaggedClass<PeriodOpened>()(
  LedgerRowKinds.PeriodOpened,
  {
    provider: Client,
    window: Window,
    periodSeq: PeriodSeq,
    resetsAt: Schema.OptionFromOptionalKey(epochMillis),
  },
) {}

/** The reserve for a provider window, in percent of the window. */
export class Reserve extends Schema.TaggedClass<Reserve>()(
  LedgerRowKinds.Reserve,
  { provider: Client, window: Window, reservePercent: percent },
) {}

/** A project's allocation of a provider window, in percent (rule 2). */
export class Allocation extends Schema.TaggedClass<Allocation>()(
  LedgerRowKinds.Allocation,
  { project: ProjectId, provider: Client, window: Window, percent },
) {}

/**
 * The owner's spend-down: the cap of a provider window for one period is
 * `levelPercent` instead of `100 - reserve` (design "Spend-down override").
 */
export class SpendDown extends Schema.TaggedClass<SpendDown>()(
  LedgerRowKinds.SpendDown,
  {
    provider: Client,
    window: Window,
    levelPercent: percent,
    periodSeq: PeriodSeq,
  },
) {}

/** Any ledger row, tagged by its {@link LedgerRowKinds} kind. */
export const LedgerRow = Schema.Union([
  Grant,
  Charged,
  GrantCanceled,
  ReadingRow,
  PeriodOpened,
  Reserve,
  Allocation,
  SpendDown,
  SpendDownCanceled,
  Retirement,
  RateUpdated,
])
