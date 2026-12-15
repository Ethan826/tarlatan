// The command `tl account [--session <id>] [--to <rev>] [--json]`
// (dogfood-40b1 rulings 1 and 6; dogfood-40b2 ruling 4) and its parser,
// apart from cli-commands.ts, which re-exports the command: it carries the
// owner's words as given and decides nothing. Each flag at most once and in
// any position; any other word, a missing value or a session id that is
// not a slug is a usage error. `--to`'s revision is carried as given; git
// resolves it in Program, which refuses one that names no commit.
import { Array as Arr, Effect, Option, Record, Result, Schema } from "effect"
import { SessionId } from "../domain/session.ts"
import {
  type CommandParser,
  type Flags,
  decodedFlag,
  flagsOf,
} from "./cli-flags.ts"

/** The flag naming the session to account for. */
const sessionFlag = "--session"

/** The flag naming the landed commit to compare with the session. */
const toFlag = "--to"

/** The switch that prints the account as JSON. */
const jsonFlag = "--json"

const showAccountClass = Schema.TaggedClass<ShowAccount>()

/**
 * `account [--session <id>] [--to <rev>] [--json]`: the session named,
 * none for the default one; the revision of the landed commit, none
 * without `--to`; and whether to print JSON instead of Markdown.
 */
export class ShowAccount extends showAccountClass("ShowAccount", {
  session: Schema.Option(SessionId),
  json: Schema.Boolean,
  to: Schema.Option(Schema.String).pipe(
    Schema.withConstructorDefault(Effect.succeed(Option.none())),
  ),
}) {}

/** The parser of `account`, by its leading word. */
export const accountParsers: ReadonlyArray<CommandParser> = [
  [
    ["account"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, { valued: [sessionFlag, toFlag], switches: [jsonFlag] }),
        accountOf,
      ),
  ],
]

/**
 * `account`: the session decoded when given, the revision `--to` names as
 * given, and whether `--json` was.
 */
const accountOf = (flags: Flags) =>
  Result.map(sessionOf(flags), (session) => {
    const json = Arr.contains(flags.switches, jsonFlag)
    const to = Record.get(flags.values, toFlag)
    return new ShowAccount({ session, json, to })
  })

/** `--session`, decoded as a session id when given. */
const sessionOf = (flags: Flags) =>
  Option.match(Record.get(flags.values, sessionFlag), {
    onNone: () => Result.succeed(Option.none<SessionId>()),
    onSome: (value) =>
      Result.map(decodedFlag(sessionFlag, SessionId, value), Option.some),
  })
