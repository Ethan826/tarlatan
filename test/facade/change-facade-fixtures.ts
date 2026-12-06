// Shared steps of the facade's `tl change` tests (dogfood-22): the open
// session's id read from the log, a change run through the CLI, its
// printed result decoded, a kept change ref's tree, and the files of a
// directory read whole, so a test can show that a store is untouched.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readdirSync, readFileSync } from "node:fs"
import { SessionOpened } from "../../src/domain/events.ts"
import { ChangeLogged } from "../../src/program/change.ts"
import { git } from "../runtime/git-repo.ts"
import { loggedEvents } from "../program/production-harness-ledger.ts"
import { type Layout } from "../program/production-harness-layout.ts"
import { cli } from "../program/production-harness-run.ts"

/** The id a `SessionOpened` names. */
const idOf = (opened: SessionOpened): string => opened.sessionId

/** `ChangeLogged` as printed: one JSON document. */
const ChangeLoggedJson = Schema.fromJsonString(ChangeLogged)

/** The id of the last session opened in the layout's log. */
export const openedSessionId = (layout: Layout) =>
  Effect.flatMap(loggedEvents(layout), (events) =>
    Effect.fromOption(
      Option.map(Arr.findLast(events, Schema.is(SessionOpened)), idOf),
    ),
  )

/** `change --by owner --note <note>` through the CLI. */
export const changeRun = (layout: Layout, note: string) =>
  cli(layout, ["change", "--by", "owner", "--note", note])

/** The printed `ChangeLogged`, decoded from the run's stdout. */
export const loggedOf = (out: ReadonlyArray<string>) =>
  Schema.decodeUnknownEffect(ChangeLoggedJson)(Arr.join(out, "\n"))

/** The tree of the commit `ref` names in the owner's repository. */
export const refTree = (layout: Layout, ref: string) =>
  git(layout.owner, "rev-parse", `${ref}^{tree}`)

/** The open ref of session `sessionId`. */
export const openRef = (sessionId: string) => `refs/tarlatan/${sessionId}/open`

/** The change ref of operation `opId` in session `sessionId`. */
export const changeRef = (sessionId: string, opId: string) =>
  `refs/tarlatan/${sessionId}/${opId}/change`

/** Every file directly in `dir`, by name, with its bytes as hexadecimal. */
export const filesIn = (dir: string): Record<string, string> => {
  const names = readdirSync(dir).sort()
  return Object.fromEntries(names.map((name) => [name, fileHex(dir, name)]))
}

/** The bytes of `name` in `dir` as hexadecimal. */
const fileHex = (dir: string, name: string) =>
  hexOf(readFileSync(`${dir}/${name}`))

/** `bytes` as lower-case hexadecimal. */
const hexOf = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
