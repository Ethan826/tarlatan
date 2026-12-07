// The parsers of the session commands: `worktree create`, `session open`
// and `close`, `reject`, `status`, `next` and `step-ended`. They stand
// apart from the launches (cli-launch-arguments.ts), the owner's rulings
// and the task commands so each command module stays short.
import { Array as Arr, Option, Record, Result, String } from "effect"
import { ChangeNote } from "../domain/change-events.ts"
import { OpId, GrantId, TrancheId } from "../domain/ids.ts"
import { type CloseKind, CloseKinds } from "../domain/session.ts"
import {
  type CliCommand,
  CloseSession,
  CreateWorktree,
  EndStep,
  FinishSession,
  OpenSession,
  RejectHandoff,
  ShowNext,
  ShowStatus,
} from "./cli-commands.ts"
import {
  type CommandParser,
  type Flags,
  decoded,
  failed,
  flagPrefix,
  flagsOf,
  noteOf,
  required,
  withNoArguments,
  UsageError,
} from "./cli-flags.ts"

/**
 * `session close --finished`'s switch that skips the gate rule
 * (dogfood-23 owner ruling 7).
 */
const withoutGateFlag = "--without-gate"

/** The parsers of `worktree create`, `session open` and `session close`. */
export const lifecycleParsers: ReadonlyArray<CommandParser> = [
  [
    ["worktree", "create"],
    (rest) => withNoArguments(rest, new CreateWorktree()),
  ],
  [
    ["session", "open"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, { valued: ["--tranche", "--task"], switches: [] }),
        openOf,
      ),
  ],
  [
    ["session", "close"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, { valued: ["--note"], switches: closeSwitches }),
        (flags) => Result.flatMap(noteNotAFlag(flags), () => closeOf(flags)),
      ),
  ],
]

/** The parsers of `reject`, `status`, `next` and `step-ended`. */
export const outcomeParsers: ReadonlyArray<CommandParser> = [
  [
    ["reject"],
    (rest) =>
      Result.map(flagsOf(rest, { valued: ["--note"], switches: [] }), rejectOf),
  ],
  [["status"], (rest) => withNoArguments(rest, new ShowStatus())],
  [
    ["next"],
    (rest) =>
      Result.map(flagsOf(rest, { valued: [], switches: ["--json"] }), nextOf),
  ],
  [["step-ended"], (rest) => stepEndedOf(rest)],
]

/**
 * The switches `session close` reads: one kind, and `--attest` and
 * `--without-gate` for `--finished`.
 */
const closeSwitches = [
  "--abandoned",
  "--interrupted",
  "--unconverged",
  "--finished",
  "--attest",
  withoutGateFlag,
]

/** The switches that go with a kind rather than name one. */
const closeOptions = ["--attest", withoutGateFlag]

/**
 * Refuses a `--note` that swallowed a gate waiver's syntax (dogfood-23 owner
 * ruling 7; correction findings F5 and, in correction 2, F3): the note
 * `--without-gate`, which is the waiver switch the owner meant to give, and,
 * when `--without-gate` is given, a note that is any of `session close`'s
 * own flag words, so the waiver's required note can never be a switch. A
 * close that requests no waiver keeps the legacy parsing: `--abandoned
 * --note --attest` records the note "--attest", as before this release.
 */
const noteNotAFlag = (flags: Flags): Result.Result<void, UsageError> =>
  Option.match(
    Option.filter(Record.get(flags.values, "--note"), (note) =>
      swallowedWaiverWord(flags, note),
    ),
    {
      onNone: () => Result.void,
      onSome: (note) => failed(`--note needs a value, not ${note}`),
    },
  )

/**
 * Whether `note` is a word of a gate waiver's syntax swallowed as the note:
 * `--without-gate` itself, or, with `--without-gate` given, any close flag.
 */
const swallowedWaiverWord = (flags: Flags, note: string) =>
  note === withoutGateFlag ||
  (Arr.contains(flags.switches, withoutGateFlag) &&
    Arr.contains([...closeSwitches, "--note"], note))

/**
 * The owner's exits by their kind flags: the closes that run over
 * `exitProduction` (see cli.ts). `--finished` is not one of them.
 */
const exitKinds: Readonly<Record<string, CloseKind>> = {
  "--abandoned": CloseKinds.Abandoned,
  "--interrupted": CloseKinds.Interrupted,
  "--unconverged": CloseKinds.Unconverged,
}

/** `session open`: both flags are required. */
const openOf = (flags: Flags) =>
  Result.flatMap(required(flags, "--tranche"), (tranche) =>
    Result.flatMap(required(flags, "--task"), (taskFile) =>
      Result.map(
        decoded(TrancheId, tranche),
        (id) => new OpenSession({ tranche: id, taskFile }),
      ),
    ),
  )

/**
 * `session close`: exactly one kind; `--attest` and `--without-gate` only
 * with `--finished`.
 */
const closeOf = (flags: Flags) =>
  Arr.match(
    Arr.filter(flags.switches, (word) => !Arr.contains(closeOptions, word)),
    {
      onEmpty: () =>
        failed(
          "session close needs --abandoned, --interrupted, --unconverged " +
            "or --finished",
        ),
      onNonEmpty: (kinds) =>
        Arr.length(kinds) > 1
          ? failed(
              "session close takes one of --abandoned, --interrupted, " +
                "--unconverged and --finished",
            )
          : closeKindOf(Arr.headNonEmpty(kinds), flags),
    },
  )

/**
 * The close command for one kind flag, with the note and whether `--attest`
 * and `--without-gate` were given.
 */
const closeKindOf = (
  kind: string,
  flags: Flags,
): Result.Result<CliCommand, UsageError> => {
  const attest = Arr.contains(flags.switches, "--attest")
  const withoutGate = Arr.contains(flags.switches, withoutGateFlag)
  if (kind === "--finished") return finishOf(noteOf(flags), attest, withoutGate)
  if (attest) return failed("--attest goes only with session close --finished")
  if (withoutGate)
    return failed(`${withoutGateFlag} goes only with session close --finished`)
  const note = noteOf(flags)
  return Option.match(Record.get(exitKinds, kind), {
    onNone: () => failed(`unknown argument: ${kind}`),
    onSome: (how) => Result.succeed(new CloseSession({ how, note })),
  })
}

/**
 * `session close --finished`: with `--without-gate`, the note must be a
 * `ChangeNote` (dogfood-23 owner ruling 7), so a missing, empty or blank
 * note, or one with a line break, is a usage error; without it, any note,
 * empty when none was given.
 */
const finishOf = (
  note: string,
  attest: boolean,
  withoutGate: boolean,
): Result.Result<CliCommand, UsageError> =>
  withoutGate
    ? Result.mapBoth(decoded(ChangeNote, note), {
        onFailure: () =>
          new UsageError({
            message: `${withoutGateFlag} needs a --note saying why`,
          }),
        onSuccess: (waived) =>
          new FinishSession({ note: waived, attest, withoutGate }),
      })
    : Result.succeed(new FinishSession({ note, attest }))

/** `reject`: an optional note. */
const rejectOf = (flags: Flags) => new RejectHandoff({ note: noteOf(flags) })

/**
 * `step-ended <opId> --grant <grantId>`: the operation first, then the grant.
 */
const stepEndedOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Option.match(
    Option.filter(
      Arr.head(rest),
      (word) => !String.startsWith(flagPrefix)(word),
    ),
    {
      onNone: () => failed("step-ended needs an operation id"),
      onSome: (opId) =>
        Result.flatMap(
          flagsOf(Arr.drop(rest, 1), { valued: ["--grant"], switches: [] }),
          (flags) =>
            Result.flatMap(required(flags, "--grant"), (grantId) =>
              endStepOf(opId, grantId),
            ),
        ),
    },
  )

/** `step-ended`'s command once both identifiers decode. */
const endStepOf = (opId: string, grantId: string) =>
  Result.flatMap(decoded(OpId, opId), (op) =>
    Result.map(
      decoded(GrantId, grantId),
      (grant) => new EndStep({ opId: op, grantId: grant }),
    ),
  )

/** `next`: `--json` or nothing. */
const nextOf = (flags: Flags) =>
  new ShowNext({ json: Arr.contains(flags.switches, "--json") })
