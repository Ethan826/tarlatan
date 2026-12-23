// The configuration's paths and its one error (plan "Slice A1", decision
// P3; batch review B05), apart from tarlatan-config.ts so the decoder of
// the file stays within its length: an absolute, normalized path, the
// supervisor's path and branch name, the ledger's directory with its
// default, and `ConfigUndecodable`.
import { Option, Result, Schema, String } from "effect"

/** The configuration file could not be decoded; `reason` says where. */
export class ConfigUndecodable extends Schema.TaggedError<ConfigUndecodable>()(
  "ConfigUndecodable",
  { reason: Schema.String },
) {}

/**
 * An absolute, normalized path: `/` and then one or more components
 * separated by single slashes, none of them `.` or `..`, with no trailing
 * slash. The layout check (batch review B05) compares these after
 * resolving links, so a component it could not interpret is refused here.
 */
export const AbsolutePath = Schema.String.check(
  Schema.isPattern(/^(?:\/(?!\.\.?(?:\/|$))[^/\0]+)+$/),
)

/**
 * The supervisor branch's `<name>` in `tarlatan/<name>`: letters, digits,
 * dot, underscore and hyphen, 1 to 64 characters, the first a letter or
 * digit, so the branch name needs no quoting.
 */
const BranchName = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
)

/**
 * Where the supervisor worktree lives and the name of its branch; moved
 * here from tarlatan-config.ts to keep that module within its length.
 */
export const Supervisor = Schema.Struct({
  path: AbsolutePath,
  name: BranchName,
})

/** The default ledger directory's name under `HOME`. */
const defaultLedgerName = ".tarlatan"

/**
 * The ledger's directory: the configured `ledgerDir`, or else
 * `<home>/.tarlatan`, the design's default, where `home` is tarlatan's own
 * `HOME`. Fails with {@link ConfigUndecodable} when neither is set or the
 * default would not be an absolute, normalized path.
 */
export const ledgerDirOf = (
  config: { readonly ledgerDir: Option.Option<string> },
  home: Option.Option<string>,
): Result.Result<string, ConfigUndecodable> =>
  Option.match(config.ledgerDir, {
    onSome: Result.succeed,
    onNone: () =>
      Option.match(home, {
        onNone: () =>
          Result.fail(
            new ConfigUndecodable({
              reason: "ledgerDir is not set and HOME is unset",
            }),
          ),
        onSome: (directory) =>
          defaultLedgerDir(`${directory}/${defaultLedgerName}`),
      }),
  })

/**
 * A default ledger directory, refused unless it is an absolute, normalized
 * path.
 */
const defaultLedgerDir = (path: string) =>
  Result.mapError(
    Schema.decodeUnknownResult(AbsolutePath)(path),
    () =>
      new ConfigUndecodable({
        reason: String.ReducerConcat.combineAll([
          `the default ledger directory ${path} `,
          "is not an absolute, normalized path",
        ]),
      }),
  )
