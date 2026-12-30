// What `tl change --settles` reads and judges beyond a change (dogfood-56
// ruling 7): under the lock, what the open session's ledger lists for each
// review the ids name, read by the lookup an overrule elsewhere uses
// (`reviewLedger`), each review once; then step 2, from that read, and
// step 4, from the snapshot before it is kept, each failing with
// `CommandRefused` and one reason. With no `--settles` nothing is read and
// nothing is refused here.
import { Array as Arr, Effect, Option } from "effect"
import type { ChangeNote } from "../domain/change-events.ts"
import type { ChangeRecorded, LoggedEvent } from "../domain/events.ts"
import { qualifiedFindingId } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { FindingSettled } from "../domain/settlement-events.ts"
import type { SettledFinding } from "../domain/task-rulings.ts"
import type { SessionSpan } from "../features/account-session.ts"
import type { Refusal } from "../features/command-refusals.ts"
import { openSpanOf } from "../features/finding-ledger-session.ts"
import {
  type SettleLedger,
  settleChangeRefusals,
  settledEvents,
  type SettlingChange,
  settleLedgerRefusals,
} from "../features/settle-change.ts"
import type { HandoffDirectory } from "./account-handoff.ts"
import { type ReviewLedger, reviewLedger } from "./account-ledger-reads.ts"
import type { SessionCapabilities } from "./session-context.ts"
import { CommandRefused } from "./session-errors.ts"

/** What step 2 reads the handoffs with: the regular files, the directory. */
export interface SettleContext {
  readonly capabilities: Pick<SessionCapabilities, "readRegularFile">
  readonly settings: { readonly stateDir: string }
}

/** The options of `tl change` the settlements are built from. */
export interface SettleOptions {
  readonly settles: ReadonlyArray<SettledFinding>
  readonly evidence: Option.Option<ChangeNote>
}

/**
 * `tl change`'s options for its settlements, none for each absent, as a
 * caller from before dogfood-56 gives them.
 */
export const settleOptionsOf = (options: {
  readonly settles?: ReadonlyArray<SettledFinding>
  readonly evidence?: Option.Option<ChangeNote>
}): SettleOptions => ({
  settles: options.settles ?? Arr.empty(),
  evidence: options.evidence ?? Option.none(),
})

/** What step 2 read: the open session's span and the ledger's lists. */
export interface SettleRead {
  readonly span: Option.Option<SessionSpan>
  readonly ledger: SettleLedger
}

/** Nothing read: no finding is named, or no session is open. */
const nothingRead: SettleRead = {
  span: Option.none(),
  ledger: { entries: Arr.empty(), findings: Arr.empty() },
}

/**
 * Step 2 (ruling 7): reads, from `state`, what the open session's ledger
 * lists for each review `settles` names, each review once in the order
 * first named, then refuses with the first refusal of the first finding
 * refused. Returns what it read, which step 4 and the batch use.
 */
export const settleListed = (
  context: SettleContext,
  logged: ReadonlyArray<LoggedEvent>,
  settles: ReadonlyArray<SettledFinding>,
) =>
  Effect.gen(function* () {
    const read = yield* ledgerRead(
      {
        files: { readRegularFile: context.capabilities.readRegularFile },
        stateDir: context.settings.stateDir,
      },
      logged,
      settles,
    )
    yield* refusedBy(settleLedgerRefusals(read.ledger, settles))
    return read
  })

/**
 * The `FindingSettled` of each finding `options` names for `recorded`, in
 * the order given (ruling 6); none without `--settles`, which the CLI
 * gives exactly when it gives `--evidence`.
 */
export const settledBatch = (
  listed: SettleRead,
  options: SettleOptions,
  recorded: ChangeRecorded,
): ReadonlyArray<FindingSettled> =>
  Option.match(options.evidence, {
    onNone: () => Arr.empty(),
    onSome: (evidence) =>
      settledEvents(listed.ledger, options.settles, recorded, evidence),
  })

/**
 * The qualified ids `settled` names, as `tl change` prints them under
 * `settled` (ruling 15); no key when there are none.
 */
export const settledKey = (
  settled: ReadonlyArray<FindingSettled>,
): { readonly settled?: ReadonlyArray<string> } =>
  Arr.match(settled, {
    onEmpty: () => ({}),
    onNonEmpty: (events) => ({
      settled: Arr.map(events, (event) =>
        qualifiedFindingId(event.reviewOpId, event.findingId),
      ),
    }),
  })

/**
 * Step 4 (ruling 7): refuses `change` with the first refusal of the first
 * finding of `settles` it cannot settle, by what step 2 read.
 */
export const settleChecked = (
  read: SettleRead,
  settles: ReadonlyArray<SettledFinding>,
  change: SettlingChange,
) =>
  Option.match(read.span, {
    onNone: () => Effect.void,
    onSome: (span) =>
      refusedBy(settleChangeRefusals(read.ledger, span, settles, change)),
  })

/** What the ledger lists for the reviews `settles` names; see above. */
const ledgerRead = (
  state: HandoffDirectory,
  logged: ReadonlyArray<LoggedEvent>,
  settles: ReadonlyArray<SettledFinding>,
): Effect.Effect<SettleRead> =>
  Option.match(
    Option.filter(openSpanOf(logged), () =>
      Arr.isReadonlyArrayNonEmpty(settles),
    ),
    {
      onNone: () => Effect.succeed(nothingRead),
      onSome: (span) =>
        Effect.map(
          Effect.forEach(
            Arr.dedupe(Arr.map(settles, (settled) => settled.reviewOpId)),
            (reviewOpId) =>
              Effect.map(reviewLedger(state, span, reviewOpId), (listed) => ({
                reviewOpId,
                listed,
              })),
          ),
          (reads) => readOf(span, reads),
        ),
    },
  )

/** What step 2 read of `span`, from each review's ledger. */
const readOf = (
  span: SessionSpan,
  reads: ReadonlyArray<{
    readonly reviewOpId: OpId
    readonly listed: ReviewLedger
  }>,
): SettleRead => ({
  span: Option.some(span),
  ledger: {
    entries: Arr.flatMap(reads, (each) => each.listed.entries),
    findings: Arr.map(reads, (each) => ({
      reviewOpId: each.reviewOpId,
      findings: each.listed.findings,
    })),
  },
})

/** Fails with `CommandRefused` when `refusals` holds one. */
const refusedBy = (refusals: ReadonlyArray<Refusal>) =>
  Arr.match(refusals, {
    onEmpty: () => Effect.void,
    onNonEmpty: (reasons) => Effect.fail(new CommandRefused({ reasons })),
  })
