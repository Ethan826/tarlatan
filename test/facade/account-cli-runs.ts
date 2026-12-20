// How account-cli-cases.test.ts runs `tl account` through the CLI (review
// mxml0ey0-tof2hb F6): a fresh log of the case's events, `--json` and
// Markdown runs over it with their streams and exit, the JSON decoded,
// and the views of the account it asserts.
import { Effect, Option, Schema } from "effect"
import { rmSync } from "node:fs"
import {
  Account,
  AccountLink,
  type AtEvent,
  type Unsupported,
} from "../../src/domain/account.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { incompleteAccountStatus } from "../../src/facade/cli-print.ts"
import { reasonWords } from "../../src/format/account.ts"
import { openedIn } from "../features/account-fixtures.ts"
import {
  type AccountState,
  accountCli,
  logged,
} from "./account-cli-fixtures.ts"

/** The JSON printout decoded back into an account. */
const decodedJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Account))

/** The log's files, the database and SQLite's two beside it. */
const logSuffixes = ["", "-wal", "-shm"]

/** Removes the state's log, so the next case writes its own. */
const freshLog = (state: AccountState) =>
  Effect.sync(() => {
    for (const suffix of logSuffixes)
      rmSync(`${state.stateDir}/log.sqlite${suffix}`, {
        recursive: false,
        force: true,
      })
  })

/**
 * `events` as the state's only log, then `tl account --json` and `tl
 * account` over it: both runs, and the JSON decoded.
 */
export const throughCli = (
  state: AccountState,
  events: ReadonlyArray<ProjectEvent>,
  ...words: ReadonlyArray<string>
) =>
  Effect.gen(function* () {
    yield* freshLog(state)
    yield* logged(state, events)
    const json = yield* accountCli(state, "--json", ...words)
    const markdown = yield* accountCli(state, ...words)
    const account = yield* decodedJson(json.out)
    return { json, markdown, account }
  })

/** Both runs' statuses and stderr. */
export const streamsOf = (run: {
  readonly json: { readonly status: number; readonly err: string }
  readonly markdown: { readonly status: number; readonly err: string }
}) => [run.json.status, run.json.err, run.markdown.status, run.markdown.err]

/** What every incomplete run must give on its streams. */
export const incompleteStreams = [
  incompleteAccountStatus,
  "",
  incompleteAccountStatus,
  "",
]

/** One path change as its kind and target path. */
const changeOf = (transition: AccountLink["transitions"][number]) => [
  transition.kind,
  transition.toPath,
]

/** Each link's path changes; null for an exclude-rules row. */
export const changesOf = (account: Account) =>
  account.rows.map((row) =>
    Schema.is(AccountLink)(row) ? row.transitions.map(changeOf) : null,
  )

/** The Markdown line of a stop at `where` for `reason`. */
export const stopLine = (reason: Unsupported["reason"], where: AtEvent) =>
  `unsupported: ${reasonWords[reason]}, at ${String(where.position)}` +
  Option.match(where.opId, { onNone: () => "", onSome: (id) => ` (op ${id})` })

/** The session's opening over the state's repository. */
export const openedOver = (state: AccountState) =>
  openedIn(`${state.repo}/.git`, state.base)
