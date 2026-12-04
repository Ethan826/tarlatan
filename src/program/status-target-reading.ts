// How the recorded binding and the configured target are read against each
// other and which of them is in force; pure over what the reads found.
import {
  ConfiguredInForce,
  NoTargetInForce,
  RecordedInForce,
  TargetBound,
  type TargetInForce,
  type TargetReading,
  TargetUncompared,
  TargetUnbound,
} from "./status-target-kinds.ts"
import { Option, Result } from "effect"
import { LayoutRefused } from "../domain/layout.ts"
import { TargetBinding, TargetBindingUnreadable } from "../domain/target.ts"
import { compareTarget } from "../features/target-binding.ts"
import { bindingPath } from "./target-binding.ts"

/** The binding against the configured target, when both could be read. */
export const targetReading = (
  stateDir: string,
  recorded: Result.Result<
    Option.Option<TargetBinding>,
    TargetBindingUnreadable
  >,
  configured: Option.Option<TargetBinding>,
): TargetReading =>
  Result.match(recorded, {
    onFailure: (unreadable) =>
      new TargetUncompared({ binding: unreadable.binding }),
    onSuccess: Option.match({
      onNone: () => new TargetUnbound(),
      onSome: (bound) => comparedWith(stateDir, bound, configured),
    }),
  })

/**
 * The recorded target when one is readable and its layout passes; the
 * configured one when none is recorded and the configured layout passes;
 * otherwise none. `recorded` fails when the binding is unreadable or its
 * layout is refused.
 */
export const inForceOf = (
  recorded: Result.Result<
    Option.Option<TargetBinding>,
    TargetBindingUnreadable | LayoutRefused
  >,
  configured: Result.Result<TargetBinding, LayoutRefused>,
): TargetInForce =>
  Result.match(recorded, {
    onFailure: () => new NoTargetInForce(),
    onSuccess: Option.match({
      onSome: (binding) => new RecordedInForce({ binding }),
      onNone: () => configuredInForce(configured),
    }),
  })

/**
 * The recorded target `bound` compared with the configured one, if that could
 * be resolved.
 */
const comparedWith = (
  stateDir: string,
  bound: TargetBinding,
  configured: Option.Option<TargetBinding>,
) =>
  Option.match(configured, {
    onNone: () => new TargetUncompared({ binding: bindingPath(stateDir) }),
    onSome: (target) =>
      Result.match(compareTarget(bindingPath(stateDir), bound, target), {
        onSuccess: () => new TargetBound({ binding: bindingPath(stateDir) }),
        onFailure: (mismatch) => mismatch,
      }),
  })

/** The configured target in force, when its layout resolved and passed. */
const configuredInForce = (
  configured: Result.Result<TargetBinding, LayoutRefused>,
): TargetInForce =>
  Result.match(configured, {
    onFailure: () => new NoTargetInForce(),
    onSuccess: (binding) => new ConfiguredInForce({ binding }),
  })
