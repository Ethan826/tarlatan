// The kinds of finding, target reading and target in force that status
// reports; apart from the settling of the target because the report's
// schema and the facade's renderer name them without the reading.
import { Schema } from "effect"
import { StoreVersionNewer } from "../domain/store-version.ts"
import {
  TargetBinding,
  TargetBindingUnreadable,
  TargetMismatch,
} from "../domain/target.ts"
/** One problem status found; see {@link StatusFinding}. */
export type StatusFinding = typeof StatusFinding.Type

/** No target binding is recorded in the state directory. */
export class TargetUnbound extends Schema.TaggedClass<TargetUnbound>()(
  "TargetUnbound",
  {},
) {}

/** The configuration names the target recorded in `binding`. */
export class TargetBound extends Schema.TaggedClass<TargetBound>()(
  "TargetBound",
  {
    binding: Schema.String,
  },
) {}

/**
 * A binding file is at `binding`, but it could not be compared with the
 * configuration: the binding is unreadable, or a configured path cannot
 * be resolved. The findings say which.
 */
export class TargetUncompared extends Schema.TaggedClass<TargetUncompared>()(
  "TargetUncompared",
  {
    binding: Schema.String,
  },
) {}

/**
 * The state directory's binding against the configuration (batch review
 * B04): none, agreeing, a `TargetMismatch` listing each difference, or not
 * compared.
 */
export const TargetReading = Schema.Union([
  TargetUnbound,
  TargetBound,
  TargetMismatch,
  TargetUncompared,
])
/** The binding against the configuration; see {@link TargetReading}. */
export type TargetReading = typeof TargetReading.Type

/** Status ran on the recorded target `binding`. */
export class RecordedInForce extends Schema.TaggedClass<RecordedInForce>()(
  "RecordedInForce",
  {
    binding: TargetBinding,
  },
) {}

/** No binding is recorded, so status ran on the configured target `binding`. */
export class ConfiguredInForce extends Schema.TaggedClass<ConfiguredInForce>()(
  "ConfiguredInForce",
  {
    binding: TargetBinding,
  },
) {}

/**
 * Status ran on no target: the findings say why. It read no ledger, so
 * the report's holds come from the log alone, and it ran no git command.
 */
export class NoTargetInForce extends Schema.TaggedClass<NoTargetInForce>()(
  "NoTargetInForce",
  {},
) {}

/** The target status ran on; see the module comment. */
export const TargetInForce = Schema.Union([
  RecordedInForce,
  ConfiguredInForce,
  NoTargetInForce,
])
/** The target status ran on; see {@link TargetInForce}. */
export type TargetInForce = typeof TargetInForce.Type

const configuredLayoutRefusedClass =
  Schema.TaggedClass<ConfiguredLayoutRefused>()

/**
 * The configured layout breaks a rule, or a path in it cannot be resolved;
 * `reasons` lists each.
 */
export class ConfiguredLayoutRefused extends configuredLayoutRefusedClass(
  "ConfiguredLayoutRefused",
  {
    reasons: Schema.NonEmptyArray(Schema.String),
  },
) {}

const recordedLayoutRefusedClass = Schema.TaggedClass<RecordedLayoutRefused>()

/**
 * The layout of the target recorded in `binding`, checked with the state
 * directory, breaks a rule or cannot be resolved; `reasons` lists each.
 */
export class RecordedLayoutRefused extends recordedLayoutRefusedClass(
  "RecordedLayoutRefused",
  {
    binding: Schema.String,
    reasons: Schema.NonEmptyArray(Schema.String),
  },
) {}

const ledgerVersionInvalidClass = Schema.TaggedClass<LedgerVersionInvalid>()

/**
 * The ledger at `path` is stamped with format version `found`, below 0,
 * which no tarlatan release writes (owner ruling P2); `reason` says so.
 * Status read none of its rows (owner ruling P6).
 */
export class LedgerVersionInvalid extends ledgerVersionInvalidClass(
  "LedgerVersionInvalid",
  {
    path: Schema.String,
    found: Schema.Int,
    reason: Schema.String,
  },
) {}

/**
 * One problem status found, reported and never refused: with the
 * configuration, the binding or a layout, or with the shared ledger's
 * format version. A ledger stamped by a newer release is
 * `StoreVersionNewer`, with its `path`, the version `found` and the one
 * `known`; one stamped below 0 is {@link LedgerVersionInvalid}. Either
 * way status read none of the ledger's rows (owner ruling P6).
 */
export const StatusFinding = Schema.Union([
  ConfiguredLayoutRefused,
  TargetBindingUnreadable,
  RecordedLayoutRefused,
  StoreVersionNewer,
  LedgerVersionInvalid,
])
