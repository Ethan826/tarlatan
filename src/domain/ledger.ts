// The shared usage ledger's records and the capability that stores them
// (design "Usage ledger", "Where the ledger lives and how instances
// coordinate", "Grant lifecycle"). The ledger is append-only: one table per
// record kind, and a ledger-wide `seq` assigned inside each write
// transaction orders every row of every table. Rows here carry no `seq`;
// a stored row is read back as a `LedgerEntry` that pairs it with its seq.
import { Record, Schema, type Effect } from "effect"
import { GrantId, LedgerSeq } from "./ids.ts"
import { LedgerRowKinds, LedgerRow } from "./ledger-rows.ts"
export {
  LedgerRowKinds,
  WindowPoints,
  Grant,
  Charged,
  GrantCanceled,
  ReadingRow,
  PeriodOpened,
  Reserve,
  Allocation,
  SpendDown,
  SpendDownEndCauses,
  SpendDownEndCause,
  SpendDownCanceled,
  Retirement,
  RateUpdated,
  LedgerRow,
} from "./ledger-rows.ts"

/** The row kinds' names, for building the store's tables. */
export const ledgerRowKindNames: ReadonlyArray<string> =
  Record.values(LedgerRowKinds)

/** A stored row with the ledger-wide sequence number it was written at. */
export interface LedgerEntry {
  readonly seq: LedgerSeq
  readonly row: LedgerRow
}

/** Every stored row, in seq order (the order transactions committed). */
export interface LedgerSnapshot {
  readonly entries: ReadonlyArray<LedgerEntry>
}

/** The ledger could not be read or written (I/O, schema or decode). */
export class LedgerError extends Schema.TaggedError<LedgerError>()(
  "LedgerError",
  { reason: Schema.String },
) {}

/**
 * Another writer held the ledger's write lock past the store's configured
 * busy timeout (the {@link LedgerStore} contract). The transaction wrote
 * nothing; the launch attempt ends and the next one tries again.
 */
export class LedgerBusy extends Schema.TaggedError<LedgerBusy>()(
  "LedgerBusy",
  {},
) {}

/**
 * A charge for a canceled grant, or a cancel for a charged one. A grant is
 * settled by exactly one of the two; the transaction writes nothing.
 */
export class GrantSettled extends Schema.TaggedError<GrantSettled>()(
  "GrantSettled",
  { grantId: GrantId },
) {}

/** What a write transaction can do: read every row, and append rows. */
export interface LedgerTx {
  /** Every stored row, including those this transaction appended. */
  readonly read: Effect.Effect<LedgerSnapshot, LedgerError>
  /**
   * Appends rows and returns the seqs written. A second charge or cancel
   * of a grant is skipped (no seq); a charge of a canceled grant or a
   * cancel of a charged one fails with {@link GrantSettled}.
   */
  readonly append: (
    rows: ReadonlyArray<LedgerRow>,
  ) => Effect.Effect<ReadonlyArray<LedgerSeq>, LedgerError | GrantSettled>
}

/**
 * The ledger as a capability: every read and write goes through
 * {@link LedgerStore.transact}, so each one sees and assigns seqs in
 * commit order.
 *
 * The busy-wait contract, which every implementation must meet: each
 * store is opened with a busy timeout, in milliseconds. A write that
 * meets another writer's lock (another store on the same ledger, in this
 * process or another) waits for it up to that timeout; if the lock is
 * released in time the write goes ahead, and if not it fails with
 * {@link LedgerBusy} and writes nothing. An implementation states how it
 * meets this and what its evidence is (dogfood-6f, owner ruling of
 * 2026-11-28).
 */
export interface LedgerStore {
  /**
   * Runs `body` inside one write transaction, which takes the ledger's
   * write lock when it begins. It commits
   * if `body` succeeds. If `body` fails, it rolls back and returns `body`'s
   * own error, and nothing is written. When another writer holds the lock,
   * it waits up to the store's configured busy timeout (the store's
   * busy-wait contract) and then fails with {@link LedgerBusy}, having
   * written nothing; it fails with
   * {@link LedgerError} on I/O, schema or decode failures. A failed COMMIT
   * is rolled back if the transaction is still open, and its error is
   * returned. The exception is a failed ROLLBACK: its error replaces
   * `body`'s, and the connection's state, including whether anything was
   * written, is then unknown. `tx` is valid only while `body` runs.
   */
  readonly transact: <A, E>(
    body: (tx: LedgerTx) => Effect.Effect<A, E>,
  ) => Effect.Effect<A, E | LedgerBusy | LedgerError>
}
