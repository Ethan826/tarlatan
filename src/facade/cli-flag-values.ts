// Reading a command's valued flags as decoded values (dogfood-24 owner
// ruling 19), shared by `implement`, `correct` and `session open`: a flag
// given decodes by its schema, one not given is none, and a flag followed
// by a flag-shaped word lacks its value, so `--reviewer --task x` is
// refused naming `--reviewer` rather than read as the reviewer `--task`,
// and `--reason --attset` is refused though `--attset` is no flag of the
// command.
import {
  Array as Arr,
  Option,
  Record,
  Result,
  type Schema,
  String,
} from "effect"
import {
  decodedFlag,
  failed,
  flagPrefix,
  type Flags,
  flagsOf,
  type FlagSpec,
  type UsageError,
} from "./cli-flags.ts"

/**
 * Reads `args` by `spec` as `flagsOf` does, after refusing a valued flag
 * whose next word starts with `--`, whether or not `spec` knows that word:
 * the flag needs a value, and no value of these commands is flag-shaped.
 */
export const strictFlagsOf = (
  args: ReadonlyArray<string>,
  spec: FlagSpec,
): Result.Result<Flags, UsageError> =>
  Result.flatMap(everyValueGiven(args, spec), () => flagsOf(args, spec))

/** A valued flag decoded by `schema`, none when it was not given. */
export const optionalValue = <A>(
  flags: Flags,
  flag: string,
  schema: Schema.Decoder<A>,
): Result.Result<Option.Option<A>, UsageError> =>
  Option.match(Record.get(flags.values, flag), {
    onNone: () => Result.succeed(Option.none<A>()),
    onSome: (value) =>
      Result.map(decodedFlag(flag, schema, value), Option.some),
  })

/** Refuses the first valued flag of `spec` followed by a flag-shaped word. */
const everyValueGiven = (
  args: ReadonlyArray<string>,
  spec: FlagSpec,
): Result.Result<void, UsageError> => {
  const lacking = ([word, next]: readonly [string, string]) =>
    Arr.contains(spec.valued, word) && String.startsWith(flagPrefix)(next)
  const pairs = Arr.zip(args, Arr.drop(args, 1))
  return Option.match(Arr.findFirst(pairs, lacking), {
    onNone: () => Result.void,
    onSome: ([flag, next]) => failed(`${flag} needs a value, not ${next}`),
  })
}
