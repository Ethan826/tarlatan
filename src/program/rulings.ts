// The owner's rulings (v0.2.0 design, "Commands and events", "Closing
// after overrules"): `ruling add --text <t> [--supersedes <id>]` and
// `overrule [<reviewOpId>:]<findingId> --note <reason>` (the qualified id
// since dogfood-14). Like `reject`, each takes the
// lock, reads the log, asks the command rules and appends one batch; it
// launches nothing, reads no HEAD and stages nothing. `ruling add`
// appends [`RulingAdded`]. `overrule` appends [`RulingAdded`,
// `FindingOverruled`] for a finding of the review awaiting its handoff,
// and since dogfood-55 [`RulingAdded`, `FindingOverruledElsewhere`] for
// any other finding of the open session's ledger, the ruling's text
// quoting the finding's summary and the owner's note. Ruling ids are
// `R1`, `R2`, ... in session order, counting both kinds.
import { Array as Arr, Effect, Option } from "effect"
import { type LoggedEvent, RulingAdded } from "../domain/events.ts"
import type { OpId, RulingId } from "../domain/ids.ts"
import { AddRuling, Overrule } from "../domain/session-commands.ts"
import type { SessionState } from "../domain/session-state.ts"
import { openSpanOf } from "../features/finding-ledger-session.ts"
import { overruleBatch } from "../features/overrule-batch.ts"
import { ledgerReviewOf, overruleKindOf } from "../features/overrule-kind.ts"
import { nextRulingId } from "../features/rulings.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import { type ReviewLedger, reviewLedger } from "./account-ledger-reads.ts"
import { ownerChecks, readLog, requireAllowed } from "./command-start.ts"
import type { SessionContext } from "./session-context.ts"

/** The owner's options for `ruling add`. */
export interface AddRulingOptions {
  /**
   * `--text`: the ruling, kept as given, line breaks included; the CLI refuses
   * an empty or blank one.
   */
  readonly text: string
  /** `--supersedes`: the earlier ruling this one replaces, if any. */
  readonly supersedes: Option.Option<RulingId>
}

/** The owner's options for `overrule`. */
export interface OverruleOptions {
  /** The finding's id within its review. */
  readonly findingId: string
  /**
   * The review a qualified id names, `<reviewOpId>:<findingId>`; none for
   * a bare id, which names the awaited review's finding (dogfood-14 owner
   * ruling 6). Since dogfood-55 it may name any review of the open
   * session's ledger.
   */
  readonly reviewOpId: Option.Option<OpId>
  /**
   * `--note`: why the owner overrules it; the CLI refuses an empty or blank
   * one.
   */
  readonly note: string
}

/** Nothing read of the ledger: no entry and no finding. */
const nothingListed: ReviewLedger = {
  entries: Arr.empty(),
  findings: Arr.empty(),
}

/**
 * `ruling add`: in an open session with no incomplete attempt, appends
 * `RulingAdded` with the session's next ruling id. Returns it.
 */
export const addRuling = (context: SessionContext, options: AddRulingOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities } = context
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      const { state } = foldSession(read.events)
      yield* requireAllowed(
        new AddRuling({ supersedes: options.supersedes }),
        state,
        ownerChecks(false, Arr.empty()),
      )
      const session = yield* Effect.fromOption(openSessionOf(state))
      const added = new RulingAdded({
        sessionId: session.opened.sessionId,
        rulingId: nextRulingId(session),
        text: options.text,
        supersedes: options.supersedes,
      })
      yield* capabilities.log.append(read.position, [added])
      return added
    }),
  )

/**
 * `overrule` (dogfood-55): where the rules allow it, appends `RulingAdded`
 * and the overrule in one batch, `FindingOverruled` for a finding of the
 * awaited review's recorded findings, `FindingOverruledElsewhere` for any
 * other finding the open session's ledger lists. For the second, it first
 * reads, under the lock, what the ledger lists for the named review, and
 * passes that to the rules as a fact (ruling 10); with no session open or
 * an incomplete attempt it reads nothing. Returns the overrule appended.
 */
export const overrule = (context: SessionContext, options: OverruleOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities } = context
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      const { state } = foldSession(read.events)
      const command = new Overrule({
        findingId: options.findingId,
        reviewOpId: options.reviewOpId,
      })
      const listed = yield* listedFor(context, read.logged, state, command)
      yield* requireAllowed(command, state, {
        ...ownerChecks(false, Arr.empty()),
        ledger: listed.entries,
      })
      const kind = yield* Effect.fromOption(overruleKindOf(state, command))
      const batch = yield* Effect.fromOption(
        overruleBatch(kind, options.note, listed.findings),
      )
      yield* capabilities.log.append(read.position, [
        batch.ruling,
        batch.overruled,
      ])
      return batch.overruled
    }),
  )

/**
 * What the open session's ledger lists for the review `command` names,
 * when it is an overrule elsewhere (`ledgerReviewOf`), read through the
 * state directory's regular files; nothing otherwise.
 */
const listedFor = (
  context: SessionContext,
  logged: ReadonlyArray<LoggedEvent>,
  state: SessionState,
  command: Overrule,
): Effect.Effect<ReviewLedger> =>
  Option.match(
    Option.product(ledgerReviewOf(state, command), openSpanOf(logged)),
    {
      onNone: () => Effect.succeed(nothingListed),
      onSome: ([reviewOpId, span]) =>
        reviewLedger(
          {
            files: { readRegularFile: context.capabilities.readRegularFile },
            stateDir: context.settings.stateDir,
          },
          span,
          reviewOpId,
        ),
    },
  )
