// The decoded configuration's shape (plan "Slice A1", decisions P3 to P5),
// apart from tarlatan-config.ts, which decodes it, so that module stays
// within its length (dogfood-33 ruling 8).
import type { Option } from "effect"
import type * as allowance from "../domain/attribute-allowance.ts"
import type { ClientPins } from "../domain/client-pins.ts"
import type { ProjectId } from "../domain/ids.ts"
import type { TaskReviewSetting } from "../domain/task-rulings.ts"
import type { ConfiguredTestCommand } from "../domain/test-commands.ts"
import type { SourcedPolicy } from "../domain/policy-sources.ts"
import type { ChecksSetting } from "../domain/check-endings.ts"
import type { ConfigAcceptedPins } from "./accepted-pins.ts"
import type { ConfigModels } from "./config-models.ts"
import type * as cache from "./reviewer-cache-variables.ts"

/** Where the project keeps its state, its checkout, its worktree and ledger. */
interface ConfigLocations {
  readonly projectId: ProjectId
  /** Holds the project's log and lock and every published state file. */
  readonly stateDir: string
  /**
   * The owner's checkout, read only when the supervisor worktree is created.
   */
  readonly ownerCheckout: string
  /** The supervisor worktree's path and the `<name>` of `tarlatan/<name>`. */
  readonly supervisor: { readonly path: string; readonly name: string }
  /**
   * The directory of the owner's one ledger, shared by every project
   * (design "Where the ledger lives"); none means the default,
   * `<HOME>/.tarlatan` (see `ledgerDirOf`).
   */
  readonly ledgerDir: Option.Option<string>
}

/** What the configuration allows and pins about the clients. */
interface ConfigClientRules
  extends ConfigAcceptedPins, ConfigModels, cache.ConfigReviewerCacheVariables {
  /** No root line, or Waxwing's one line (decision M09, batch review B06). */
  readonly attributeAllowance: allowance.ApprovedAttributeAllowance
  /**
   * Each client's pinned `--version` output, trimmed (decision P4); only a
   * client some role uses must have one (client-pins.ts).
   */
  readonly pins: ClientPins
}

/** The commands and the task review setting the configuration names. */
interface ConfigCommands {
  /**
   * The commands Claude's editing profile allows as exact `Bash(...)`
   * rules, in the file's order; empty when the key is absent. Not part
   * of the target binding (dogfood-3b).
   */
  readonly checkCommands: ReadonlyArray<string>
  /**
   * The test commands `tl-test` may run for `implement` and `correct`, in
   * the file's order, every default filled in; empty when the key is
   * absent (dogfood-11 ruling 1). Not part of the target binding: the
   * kept launch file records what an agent could run (ruling 11).
   */
  readonly testCommands: ReadonlyArray<ConfiguredTestCommand>
  /**
   * The task reviewer's client, only Codex, and whether `session open`
   * requires a usable review at the task's digest; Codex and not required
   * when the key is absent (dogfood-18 owner ruling 5). Not part of the
   * target binding (design ruling 2).
   */
  readonly taskReview: TaskReviewSetting
  /**
   * The client policy the `clients` key gives, resolved over the default,
   * with each field's source (clients-config.ts; dogfood-24 owner rulings 3
   * and 18): the default, every source `default`, when the key is absent.
   * `session open` resolves its flags over it and records the result. Not
   * part of the target binding.
   */
  readonly clients: SourcedPolicy
}

/** The checks the configuration names. */
interface ConfigChecks {
  /**
   * The `checks` block `tl check` runs (tarlatan-config-checks.ts;
   * dogfood-26 ruling 1): the setup, if any, and the commands; none when
   * the key is absent. Not part of the target binding: each check records
   * what it ran.
   */
  readonly checks: Option.Option<ChecksSetting>
}

/** The decoded configuration. */
export interface TarlatanConfig
  extends ConfigLocations, ConfigClientRules, ConfigCommands, ConfigChecks {}
