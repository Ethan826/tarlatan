// The target `tl change` runs on (dogfood-22 owner ruling 10, F18, and
// correction finding 1): settled as the owner's exits settle theirs
// (`exitTarget`), the recorded binding first, but with the layout rules
// over the paths the command uses. The ledger's directory is never
// resolved, so a ledger directory that cannot be searched or opened does
// not stop a command that never opens the ledger.
import { Effect, Option } from "effect"
import type { TargetBinding } from "../domain/target.ts"
import {
  checkLedgerlessLayout,
  type LedgerlessLayout,
} from "../features/layout.ts"
import type { TarlatanConfig } from "../format/tarlatan-config.ts"
import { resolvedPath } from "./layout.ts"
import {
  configuredLayout,
  readConfiguration,
  type SettledTarget,
  targetOf,
} from "./production-target.ts"
import { checkedStoreDirectory } from "./store-directory.ts"
import { recordedTarget } from "./target-binding.ts"

/**
 * The target `tl change` runs on, for the configuration at `configPath`:
 * the recorded target when a binding is recorded, else the configured one
 * (`environment` supplies `HOME` for its default ledger path, which is
 * kept as written). An entry at the state directory that is not a
 * directory is refused first, as `exitTarget` refuses it. The state
 * directory, the owner's checkout and the supervisor worktree are then
 * resolved and checked by every layout rule but the ledger's. Records and
 * creates nothing. Fails with `ConfigUndecodable`, `StoreDirectoryRefused`,
 * `TargetBindingUnreadable` or `LayoutRefused`, among others.
 */
export const changeTarget = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
) =>
  Effect.gen(function* () {
    const config = yield* readConfiguration(configPath)
    yield* checkedStoreDirectory(config.stateDir)
    const recorded = yield* recordedTarget(config.stateDir)
    const target = yield* Option.match(recorded, {
      onSome: Effect.succeed,
      onNone: () => unboundChangeTarget(config, environment),
    })
    yield* checkedLedgerless({
      stateDir: config.stateDir,
      ownerCheckout: target.ownerCheckout,
      supervisor: target.supervisor.path,
    })
    return { config, target } satisfies SettledTarget
  })

/**
 * The paths of `layout` resolved and checked by every rule but the
 * ledger's: their canonical paths, or `LayoutRefused`. Reads only.
 */
const checkedLedgerless = (layout: LedgerlessLayout) =>
  Effect.gen(function* () {
    const canonical = yield* Effect.all({
      stateDir: resolvedPath(layout.stateDir),
      ownerCheckout: resolvedPath(layout.ownerCheckout),
      supervisor: resolvedPath(layout.supervisor),
    })
    yield* Effect.fromResult(checkLedgerlessLayout(canonical))
    return canonical
  })

/**
 * The configured target with no binding recorded: its paths canonical but
 * the ledger's, which is kept as configured and never resolved.
 */
const unboundChangeTarget = (
  config: TarlatanConfig,
  environment: Readonly<Record<string, string | undefined>>,
) =>
  Effect.gen(function* () {
    const layout = yield* Effect.fromResult(
      configuredLayout(config, environment),
    )
    const canonical = yield* checkedLedgerless(layout)
    const target: TargetBinding = targetOf(config, {
      ...canonical,
      ledgerDir: layout.ledgerDir,
    })
    return target
  })
