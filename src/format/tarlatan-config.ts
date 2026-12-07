// The configuration file (plan "Slice A1", decisions P3 to P5): one JSON
// object naming the project, the state directory, the owner's checkout,
// the supervisor worktree's path and branch name, the root
// `.gitattributes` allowance (decision M09) and the client version pins.
// It names no Claude settings file, since tarlatan writes the editing
// profile itself (batch review B03), and no grant estimate, since every
// role reserves the policy's `initialEstimate` (decision P5, batch review
// B10). It may name check commands, which the editing profile then
// allows as exact Bash rules (dogfood-3b, check-command.ts); they are not
// part of the target binding. It may name test commands, which
// `implement` and `correct` let `tl-test` run (dogfood-11,
// test-commands.ts); they are not part of the binding either. It may name
// `taskReview: { client, required }` (dogfood-18), not bound either;
// absent, the task reviewer is Codex and no review is required. It may name
// `clients` (dogfood-24, clients-config.ts), not bound either; absent, the
// default policy. It may name `checks` (dogfood-26,
// tarlatan-config-checks.ts), the commands `tl check` runs, not bound
// either; absent, `tl check` is refused. Decoding is
// strict: an unknown key, a relative path, a missing pin, a refused check
// command or a malformed value refuses the whole file, because a key the
// decoder ignored could be a setting the owner believes is in force.
import { Option, Result, Schema, String } from "effect"
import { ApprovedAttributeAllowance } from "../domain/attribute-allowance.ts"
import {
  type ClientInUse,
  type ClientPins,
  unpinnedInUse,
} from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import { ProjectId } from "../domain/ids.ts"
import {
  defaultTaskReviewSetting,
  TaskReviewSetting,
} from "../domain/task-rulings.ts"
import { withoutByteOrderMark } from "./byte-order-mark.ts"
import type { ConfiguredTestCommand } from "../domain/test-commands.ts"
import { configuredTestCommands, TestCommandsField } from "./test-commands.ts"
import { CheckCommands } from "./check-commands-field.ts"
import type { SourcedPolicy } from "../domain/policy-sources.ts"
import { decodeClientsSetting } from "./clients-config.ts"
import { decodeChecksSetting } from "./tarlatan-config-checks.ts"
import type { ChecksSetting } from "../domain/check-endings.ts"
import { AbsolutePath, ConfigUndecodable } from "./config-paths.ts"

/** The configuration's error and ledger directory; see config-paths.ts. */
export { ConfigUndecodable, ledgerDirOf } from "./config-paths.ts"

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
   * `<HOME>/.tarlatan` (see {@link ledgerDirOf}).
   */
  readonly ledgerDir: Option.Option<string>
}

/** What the configuration allows and pins about the clients. */
interface ConfigClientRules {
  /** No root line, or Waxwing's one line (decision M09, batch review B06). */
  readonly attributeAllowance: ApprovedAttributeAllowance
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

/** The file's fields as its schema decodes them. */
type ConfigFileFields = typeof ConfigFile.Type

/** The keys decoded in modules of their own (`clients`, `checks`). */
type OwnModuleKeys = "clients" | "checks"

/** The file's fields besides those decoded in modules of their own. */
type PlainFileFields = Omit<ConfigFileFields, OwnModuleKeys>

/** The configuration besides the keys decoded in modules of their own. */
type PlainConfig = Omit<TarlatanConfig, OwnModuleKeys>

/**
 * The supervisor branch's `<name>` in `tarlatan/<name>`: letters, digits,
 * dot, underscore and hyphen, 1 to 64 characters, the first a letter or
 * digit, so the branch name needs no quoting.
 */
const BranchName = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
)

/** The file name of the ledger in its directory. */
export const ledgerFileName = "ledger.sqlite"

/**
 * A client version pin: the client's `--version` output, trimmed (decision P4).
 */
const Pin = Schema.String.check(Schema.isNonEmpty())

/**
 * The pins as written: each client's optional, since only a client some
 * role uses needs one (client-pins.ts).
 */
const Pins = Schema.Struct({
  [Clients.Claude]: Schema.optionalKey(Pin),
  [Clients.Codex]: Schema.optionalKey(Pin),
})

/** Where the supervisor worktree lives and the name of its branch. */
const Supervisor = Schema.Struct({ path: AbsolutePath, name: BranchName })

/** The file as written. */
const ConfigFile = Schema.Struct({
  projectId: ProjectId,
  stateDir: AbsolutePath,
  ownerCheckout: AbsolutePath,
  supervisor: Supervisor,
  ledgerDir: Schema.optionalKey(AbsolutePath),
  attributeAllowance: ApprovedAttributeAllowance,
  pins: Pins,
  checkCommands: Schema.optionalKey(CheckCommands),
  testCommands: Schema.optionalKey(TestCommandsField),
  taskReview: Schema.optionalKey(TaskReviewSetting),
  clients: Schema.optionalKey(Schema.Unknown),
  checks: Schema.optionalKey(Schema.Unknown),
})

/**
 * Decodes the configuration file's text. Fails with
 * {@link ConfigUndecodable} when the text is not JSON, a key is unknown
 * or missing, a path is not absolute, a pin is empty, a check command is
 * refused (the reason names the entry), or a value is malformed. An
 * absent `checkCommands` is an empty list, and an absent `taskReview` is
 * Codex with no review required; a `taskReview` must hold exactly
 * `client` (`codex`) and a boolean `required`. An absent `clients` is the
 * default policy; a refused one fails with clients-config.ts's reason
 * (dogfood-24 owner ruling 18). An absent `checks` is none; a refused one
 * fails with tarlatan-config-checks.ts's reason, which names its path
 * (dogfood-26 ruling 1). A pin missing for a client the resolved policy
 * or the task review uses is refused, `pins: no pin for <client>, which
 * <role> uses` (client-pins.ts). One leading byte order mark is dropped
 * first (focused re-review finding 2).
 */
export const decodeTarlatanConfig = (
  text: string,
): Result.Result<TarlatanConfig, ConfigUndecodable> =>
  Result.flatMap(
    Result.mapError(
      decodeFile(withoutByteOrderMark(text)),
      (error) => new ConfigUndecodable({ reason: String.trim(error.message) }),
    ),
    withClients,
  ).pipe(Result.flatMap(withPinsInUse))

/**
 * The configuration when every client in use has a pin; otherwise the
 * refusal naming the first role whose client has none.
 */
const withPinsInUse = (
  config: TarlatanConfig,
): Result.Result<TarlatanConfig, ConfigUndecodable> =>
  Option.match(unpinnedInUse(config.clients.policy, config.pins), {
    onNone: () => Result.succeed(config),
    onSome: (used) => Result.fail(unpinned(used)),
  })

/** The refusal of a configuration with no pin for `used`'s client. */
const unpinned = (used: ClientInUse) =>
  new ConfigUndecodable({
    reason: `pins: no pin for ${used.client}, which ${used.role} uses`,
  })

/**
 * The file's `clients` key decoded into the resolved policy
 * (clients-config.ts; dogfood-24 owner ruling 18) and its `checks` key
 * into the check setting (tarlatan-config-checks.ts; dogfood-26 ruling 1),
 * the first reason refusing the whole file, then the rest of the
 * configuration.
 */
const withClients = ({
  clients,
  checks,
  ...file
}: ConfigFileFields): Result.Result<TarlatanConfig, ConfigUndecodable> =>
  Result.mapBoth(
    Result.all({
      clients: decodeClientsSetting(clients),
      checks: decodeChecksSetting(checks),
    }),
    {
      onFailure: (reason) => new ConfigUndecodable({ reason }),
      onSuccess: (decoded) => ({ ...configOf(file), ...decoded }),
    },
  )

/** The configuration with every absent key's default filled in. */
const configOf = ({
  ledgerDir,
  checkCommands,
  testCommands,
  taskReview,
  ...rest
}: PlainFileFields): PlainConfig => ({
  ...rest,
  ledgerDir: Option.fromNullishOr(ledgerDir),
  taskReview: Option.getOrElse(
    Option.fromNullishOr(taskReview),
    () => defaultTaskReviewSetting,
  ),
  checkCommands: Option.getOrElse(
    Option.fromNullishOr(checkCommands),
    (): ReadonlyArray<string> => [],
  ),
  testCommands: Option.match(Option.fromNullishOr(testCommands), {
    onNone: (): ReadonlyArray<ConfiguredTestCommand> => [],
    onSome: configuredTestCommands,
  }),
})

const decodeFile = Schema.decodeUnknownResult(
  Schema.fromJsonString(ConfigFile),
  {
    onExcessProperty: "error",
  },
)
