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
// either; absent, `tl check` is refused. It may name `acceptedPins`
// (dogfood-29, accepted-pins.ts), `models` (dogfood-31,
// config-models.ts) and `reviewerCacheVariables` (dogfood-33,
// reviewer-cache-variables.ts), not bound either. The decoded shape is
// tarlatan-config-shape.ts. Decoding is
// strict: an unknown key, a relative path, a missing pin, a refused check
// command or a malformed value refuses the whole file, because a key the
// decoder ignored could be a setting the owner believes is in force.
import { Array as Arr, Option, Result, Schema, String } from "effect"
import { ApprovedAttributeAllowance } from "../domain/attribute-allowance.ts"
import { ProjectId } from "../domain/ids.ts"
import {
  defaultTaskReviewSetting,
  TaskReviewSetting,
} from "../domain/task-rulings.ts"
import { withoutByteOrderMark } from "./byte-order-mark.ts"
import type { ConfiguredTestCommand } from "../domain/test-commands.ts"
import { configuredTestCommands, TestCommandsField } from "./test-commands.ts"
import { CheckCommands } from "./check-commands-field.ts"
import { decodeClientsSetting } from "./clients-config.ts"
import { decodeChecksSetting } from "./tarlatan-config-checks.ts"
import { AbsolutePath, ConfigUndecodable, Supervisor } from "./config-paths.ts"
import { Pins, withPinsInUse } from "./config-pins.ts"
import { decodeAcceptedPins } from "./accepted-pins.ts"
import { decodeModels } from "./config-models.ts"
import { decodeReviewerCacheVariables } from "./reviewer-cache-variables.ts"
import type { TarlatanConfig } from "./tarlatan-config-shape.ts"

/** The configuration's error and ledger directory; see config-paths.ts. */
export { ConfigUndecodable, ledgerDirOf } from "./config-paths.ts"

/** The decoded configuration; see tarlatan-config-shape.ts. */
export type { TarlatanConfig } from "./tarlatan-config-shape.ts"

/** The file's fields as its schema decodes them. */
type ConfigFileFields = typeof ConfigFile.Type

/** The keys decoded in modules of their own before dogfood-33. */
type EarlierModuleKeys = "clients" | "checks" | "acceptedPins" | "models"

/** The keys decoded in modules of their own. */
type OwnModuleKeys = EarlierModuleKeys | "reviewerCacheVariables"

/** The file's fields besides those decoded in modules of their own. */
type PlainFileFields = Omit<ConfigFileFields, OwnModuleKeys>

/** The configuration besides the keys decoded in modules of their own. */
type PlainConfig = Omit<TarlatanConfig, OwnModuleKeys>

/** The file name of the ledger in its directory. */
export const ledgerFileName = "ledger.sqlite"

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
  acceptedPins: Schema.optionalKey(Schema.Unknown),
  models: Schema.optionalKey(Schema.Unknown),
  reviewerCacheVariables: Schema.optionalKey(Schema.Unknown),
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
 * (dogfood-26 ruling 1). An absent `acceptedPins` is empty; a refused one
 * fails with accepted-pins.ts's reason (dogfood-29); an absent `models` is
 * the verified model, a refused one config-models.ts's. An absent
 * `reviewerCacheVariables` is empty; a refused one fails with
 * reviewer-cache-variables.ts's reason (dogfood-33). A pin missing for a
 * client the resolved policy or the task review uses is refused, `pins:
 * no pin for <client>, which <role> uses` (config-pins.ts). One leading
 * byte order mark is dropped first (focused re-review finding 2).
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
 * The file's `clients` key decoded into the resolved policy
 * (clients-config.ts; dogfood-24 owner ruling 18) and its `checks` key
 * into the check setting (tarlatan-config-checks.ts; dogfood-26 ruling 1),
 * with the other keys decoded in modules of their own, the first reason
 * refusing the whole file, then the rest of the configuration.
 */
const withClients = ({
  clients,
  checks,
  acceptedPins,
  models,
  reviewerCacheVariables: cacheNames,
  ...file
}: ConfigFileFields): Result.Result<TarlatanConfig, ConfigUndecodable> =>
  Result.mapBoth(
    Result.all({
      clients: decodeClientsSetting(clients),
      checks: decodeChecksSetting(checks),
      acceptedPins: decodeAcceptedPins(acceptedPins),
      models: decodeModels(models),
      reviewerCacheVariables: decodeReviewerCacheVariables(cacheNames),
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
    (): ReadonlyArray<string> => Arr.empty(),
  ),
  testCommands: Option.match(Option.fromNullishOr(testCommands), {
    onNone: (): ReadonlyArray<ConfiguredTestCommand> => Arr.empty(),
    onSome: configuredTestCommands,
  }),
})

const decodeFile = Schema.decodeUnknownResult(
  Schema.fromJsonString(ConfigFile),
  {
    onExcessProperty: "error",
  },
)
