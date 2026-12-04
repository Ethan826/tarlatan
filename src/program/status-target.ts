// The target `status` runs on, and what it found wrong on the way
// (re-review R03; batch review B04 and B05; plan "Commands and their
// prerequisites", AC1). Status never refuses here. A configured layout
// that breaks a rule or cannot be resolved, the default ledger directory
// among its paths when HOME is unset (follow-up review at 3b72efc, finding
// 4), a binding that cannot be read or decoded, and a recorded target
// whose layout breaks a rule are each a finding. Status then runs on the
// recorded target when a binding is recorded, readable and its layout passes;
// on the configured target when none is recorded and the configured layout
// passes; and otherwise on no target, without guessing a replacement.
// Everything here reads only.
import { Array as Arr, Effect, Option, Result } from "effect"
import { constant } from "effect/Function"
import { type CanonicalLayout, LayoutRefused } from "../domain/layout.ts"
import { TargetBinding, TargetBindingUnreadable } from "../domain/target.ts"
import { checkLayout } from "../features/layout.ts"
import type {
  ConfigUndecodable,
  TarlatanConfig,
} from "../format/tarlatan-config.ts"
import { resolvedLayout } from "./layout.ts"
import { checkedTargetLayout, targetOf } from "./production-target.ts"
import { bindingPath, recordedTarget } from "./target-binding.ts"
export {
  ConfiguredLayoutRefused,
  RecordedLayoutRefused,
  LedgerVersionInvalid,
  TargetUnbound,
  TargetBound,
  TargetUncompared,
  RecordedInForce,
  ConfiguredInForce,
  NoTargetInForce,
} from "./status-target-kinds.ts"
export {
  StatusFinding,
  TargetReading,
  TargetInForce,
} from "./status-target-kinds.ts"
import {
  ConfiguredLayoutRefused,
  RecordedLayoutRefused,
} from "./status-target-kinds.ts"
import type {
  StatusFinding,
  TargetReading,
  TargetInForce,
} from "./status-target-kinds.ts"
import { targetReading, inForceOf } from "./status-target-reading.ts"

/**
 * What status settled before reading the state: the findings, the binding's
 * reading and the target in force.
 */
export interface StatusTarget {
  readonly findings: ReadonlyArray<StatusFinding>
  readonly target: TargetReading
  readonly inForce: TargetInForce
}

/**
 * Settles the target status runs on for `config`, whose layout as
 * written is `layout`, or why its ledger directory could not be settled
 * (see the module comment). Reads only; never fails.
 */
export const statusTarget = (
  config: TarlatanConfig,
  layout: Result.Result<CanonicalLayout, ConfigUndecodable>,
): Effect.Effect<StatusTarget> =>
  Effect.gen(function* () {
    const { stateDir } = config
    const resolved = yield* resolvedConfigured(layout)
    const configured = Result.map(resolved, (canonical) =>
      targetOf(config, canonical),
    )
    const configuredUsable = Result.flatMap(resolved, usableTarget(config))
    const recorded = yield* Effect.result(recordedTarget(stateDir))
    const recordedLayout = yield* Effect.result(
      layoutChecked(stateDir, Result.getOrElse(recorded, noBinding)),
    )
    return {
      findings: findingsOf(stateDir, {
        configuredUsable,
        recorded,
        recordedLayout,
      }),
      target: targetReading(stateDir, recorded, Result.getSuccess(configured)),
      inForce: inForceOf(
        Result.flatMap(recorded, keptIfPassed(recordedLayout)),
        configuredUsable,
      ),
    }
  })

/** The configured layout resolved, or the reason it could not be. */
const resolvedConfigured = (
  layout: Result.Result<CanonicalLayout, ConfigUndecodable>,
) =>
  Effect.result(
    Effect.flatMap(
      Effect.fromResult(Result.mapError(layout, ledgerUnresolved)),
      resolvedLayout,
    ),
  )

/** What status settled about the configured and the recorded targets. */
interface TargetChecks {
  readonly configuredUsable: Result.Result<TargetBinding, LayoutRefused>
  readonly recorded: Result.Result<
    Option.Option<TargetBinding>,
    TargetBindingUnreadable
  >
  readonly recordedLayout: Result.Result<void, LayoutRefused>
}

/**
 * The findings of the checks: the configured layout's refusal, the
 * binding's unreadability and the recorded layout's refusal, in that order.
 */
const findingsOf = (
  stateDir: string,
  checks: TargetChecks,
): ReadonlyArray<StatusFinding> =>
  Arr.getSomes([
    Option.map(Result.getFailure(checks.configuredUsable), configuredRefused),
    Result.getFailure(checks.recorded),
    Option.map(
      Result.getFailure(checks.recordedLayout),
      recordedRefused(stateDir),
    ),
  ])

/**
 * A configured ledger directory that could not be settled, such as the
 * default with HOME unset, as a layout path that cannot be resolved.
 */
const ledgerUnresolved = (undecodable: ConfigUndecodable): LayoutRefused =>
  new LayoutRefused({
    reasons: [`cannot resolve the ledger directory: ${undecodable.reason}`],
  })

/** No binding to check, for a binding that could not be read. */
const noBinding = (): Option.Option<TargetBinding> => Option.none()

/**
 * The configured target, when its resolved layout `canonical` passes the layout
 * rules.
 */
const usableTarget = (config: TarlatanConfig) => (canonical: CanonicalLayout) =>
  Result.map(checkLayout(canonical), constant(targetOf(config, canonical)))

/**
 * `value`, when the layout check `checked` passed; otherwise the check's
 * refusal.
 */
const keptIfPassed =
  (checked: Result.Result<void, LayoutRefused>) =>
  <A>(value: A): Result.Result<A, LayoutRefused> =>
    Result.map(checked, constant(value))

/**
 * The layout of the recorded target `bound`, if any, checked with `stateDir`;
 * nothing to check passes.
 */
const layoutChecked = (stateDir: string, bound: Option.Option<TargetBinding>) =>
  Option.match(bound, {
    onNone: () => Effect.void,
    onSome: (binding) => Effect.asVoid(checkedTargetLayout(stateDir, binding)),
  })

/** The configured layout's refusal as a finding. */
const configuredRefused = (refused: LayoutRefused): StatusFinding =>
  new ConfiguredLayoutRefused({ reasons: refused.reasons })

/** The recorded layout's refusal as a finding naming the binding. */
const recordedRefused =
  (stateDir: string) =>
  (refused: LayoutRefused): StatusFinding =>
    new RecordedLayoutRefused({
      binding: bindingPath(stateDir),
      reasons: refused.reasons,
    })
