// The parsers of the session and step commands: `worktree create`,
// `session open` and `close`, `implement`, `review`, `correct`, `reject`,
// `status`, `next` and `step-ended`. They stand apart from the owner's
// rulings and the task commands so each command module stays short.
import { Array as Arr, Option, Record, Result, String } from "effect"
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
  RunCorrect,
  RunImplement,
  RunReview,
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
        closeOf,
      ),
  ],
]

/** The parsers of `implement`, `review` and `correct`. */
export const stepParsers: ReadonlyArray<CommandParser> = [
  [
    ["implement"],
    (rest) =>
      Result.map(
        flagsOf(rest, { valued: [], switches: ["--waive"] }),
        implementOf,
      ),
  ],
  [
    ["review"],
    (rest) =>
      Result.map(
        flagsOf(rest, { valued: [], switches: ["--waive", "--attest"] }),
        reviewOf,
      ),
  ],
  [
    ["correct"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, {
          valued: ["--findings"],
          switches: ["--waive", "--attest"],
        }),
        correctOf,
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
 * The switches `session close` reads: one kind, and `--attest` for
 * `--finished`.
 */
const closeSwitches = [
  "--abandoned",
  "--interrupted",
  "--unconverged",
  "--finished",
  "--attest",
]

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

/** `session close`: exactly one kind; `--attest` only with `--finished`. */
const closeOf = (flags: Flags) =>
  Arr.match(
    Arr.filter(flags.switches, (word) => word !== "--attest"),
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
          : closeKindOf(
              Arr.headNonEmpty(kinds),
              noteOf(flags),
              Arr.contains(flags.switches, "--attest"),
            ),
    },
  )

/**
 * The owner's exits by their kind flags: the closes that run over
 * `exitProduction` (see cli.ts). `--finished` is not one of them.
 */
const exitKinds: Readonly<Record<string, CloseKind>> = {
  "--abandoned": CloseKinds.Abandoned,
  "--interrupted": CloseKinds.Interrupted,
  "--unconverged": CloseKinds.Unconverged,
}

/**
 * The close command for one kind flag, with the note and whether `--attest` was
 * given.
 */
const closeKindOf = (
  kind: string,
  note: string,
  attest: boolean,
): Result.Result<CliCommand, UsageError> => {
  if (kind === "--finished")
    return Result.succeed(new FinishSession({ note, attest }))
  if (attest) return failed("--attest goes only with session close --finished")
  return Option.match(Record.get(exitKinds, kind), {
    onNone: () => failed(`unknown argument: ${kind}`),
    onSome: (how) => Result.succeed(new CloseSession({ how, note })),
  })
}

/** `review`: `--waive` and `--attest`, each optional. */
const reviewOf = (flags: Flags) =>
  new RunReview({
    waive: Arr.contains(flags.switches, "--waive"),
    attest: Arr.contains(flags.switches, "--attest"),
  })

/**
 * `correct`: `--findings` is required; `--waive` and `--attest` are optional.
 */
const correctOf = (flags: Flags) =>
  Result.map(
    required(flags, "--findings"),
    (findingsFile) =>
      new RunCorrect({
        findingsFile,
        waive: Arr.contains(flags.switches, "--waive"),
        attest: Arr.contains(flags.switches, "--attest"),
      }),
  )

/** `reject`: an optional note. */
const rejectOf = (flags: Flags) => new RejectHandoff({ note: noteOf(flags) })

/** `implement`: `--waive` or nothing. */
const implementOf = (flags: Flags) =>
  new RunImplement({ waive: Arr.contains(flags.switches, "--waive") })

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
