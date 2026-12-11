// Shared steps of the dogfood-37 Program tests: the owner's change writing
// `AGENTS.md` and `docs/progress.md`, a Claude edit of another file, a
// review as the schedule names it, and reads of a brief's sections and of
// one change's path lines.
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { writeFileSync } from "node:fs"
import type { ChangeRecorded } from "../../src/domain/change-events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { scheduledReviewOf } from "../../src/features/review-schedule.ts"
import { foldSession } from "../../src/features/session.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import type { Role } from "../../src/domain/roles.ts"
import { briefOf, launchedAt } from "./back-up-repository-fixtures.ts"
import { changed } from "./change-steps.ts"
import { changesLogged, written } from "./change-real-fixtures.ts"
import { editing, reviewed } from "./handoff-steps.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** The heading of the section dogfood-37 adds. */
export const earlierHeading = "## Changes logged earlier in this session"

/** The review brief's heading of the changes since the last review. */
export const reviewWindowHeading = "## Logged changes since the last review"

/** The correction brief's heading of the changes since the review. */
export const correctionWindowHeading = "## Changes logged since the review"

/** What a path line says when the tree has what the change wrote. */
export const hasIt = "this tree has what the change wrote"

/** What a path line says when the tree differs there. */
export const differsFromIt = "this tree differs from what the change wrote"

/** The text of `AGENTS.md` the owner's change writes. */
export const agentsText = "# Agents\n\nThe rule paragraph.\n"

/** The text of `docs/progress.md` the owner's change writes. */
export const progressText = "# Progress\n\n- [x] 1. The greeting\n"

/**
 * Writes `AGENTS.md` and `docs/progress.md` and logs them with `tl change
 * --by owner`, as Waxwing-10's coordinator logged its paragraph.
 */
export const loggedEarlier = (harness: Harness) =>
  Effect.suspend(() => {
    written(harness, "AGENTS.md", agentsText)
    written(harness, "docs/progress.md", progressText)
    return lastChangeAfter(harness, changed(harness))
  })

/** `logging` run, then the last `ChangeRecorded` in the log. */
export const lastChangeAfter = <E, R>(
  harness: Harness,
  logging: Effect.Effect<unknown, E, R>,
) =>
  Effect.flatMap(Effect.andThen(logging, changesLogged(harness)), (changes) =>
    Effect.fromOption(Arr.last(changes)),
  )

/** A Claude edit writing `text` to `path` and handing off `handoff`. */
export const editingAt = (
  path: string,
  text: string,
  handoff: string,
): ClientScript => ({
  ...editing("unused", handoff),
  alongside: (launch) => {
    writeFileSync(`${launch.cwd}/${path}`, text)
  },
})

/** The corrector's edit of `docs/progress.md`, not of `AGENTS.md`. */
export const progressEdit = editingAt(
  "docs/progress.md",
  "# Progress\n\n- [x] 1. The greeting, named\n",
  "Updated the progress file.",
)

/**
 * `review --waive --attest` with a clean review played by the client the
 * schedule names: Claude's script for Claude, Codex's for Codex.
 */
export const reviewedAsScheduled = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), (events) => {
    const client = Option.map(
      scheduledReviewOf(foldSession(events).state),
      (choice) => choice.client,
    )
    return reviewed(
      harness,
      Option.contains(client, Clients.Claude)
        ? claudeReviewClean
        : codexReviewClean,
    )
  })

/**
 * The section of `brief` under `heading`, up to the next heading; empty
 * when the brief has no such section.
 */
export const sectionOf = (brief: string, heading: string) =>
  Option.getOrElse(
    Option.map(Arr.get(Str.split(brief, `${heading}\n`), 1), untilNextHeading),
    () => "",
  )

/** `text` up to its next heading. */
const untilNextHeading = (text: string) =>
  Arr.getUnsafe(Str.split(text, "\n## "), 0)

/** The recorded brief of the `index`th attempt in `role`, from 0. */
export const briefAt = (harness: Harness, role: Role, index: number) =>
  Effect.flatMap(launchedAt(harness, role, index), (intent) =>
    briefOf(harness, intent),
  )

/** How many times `part` occurs in `text`. */
export const occurrences = (text: string, part: string) =>
  Arr.length(Str.split(text, part)) - 1

/** The header line of `change`'s entry, as far as its note. */
export const entryOf = (change: ChangeRecorded) =>
  `Change ${change.opId}, logged by ${change.by}:`

/**
 * The path line of `change`'s path `path`, with its recorded status, saying
 * the tree has what the change wrote when `has`.
 */
export const pathLineOf = (
  change: ChangeRecorded,
  path: string,
  has: boolean,
) => {
  const status = Option.getOrElse(
    Option.map(
      Arr.findFirst(change.paths, (each) => each.path === path),
      (each) => each.status,
    ),
    () => "unrecorded",
  )
  return `- ${status} "${path}": ${has ? hasIt : differsFromIt}`
}

/**
 * Asserts `brief` lists `change` once, in its earlier section alone, with
 * each of `expected`'s paths saying what the tree has there.
 */
export const listsEarlier = (
  brief: string,
  change: ChangeRecorded,
  expected: ReadonlyArray<readonly [string, boolean]>,
) => {
  const earlier = sectionOf(brief, earlierHeading)
  const lines = Arr.map(expected, ([path, has]) =>
    pathLineOf(change, path, has),
  )
  const pointer = `Patch in the session record: \`${change.patchFile}\``
  return {
    once: occurrences(brief, entryOf(change)) === 1,
    inEarlier: occurrences(earlier, entryOf(change)) === 1,
    lines: Arr.every(lines, (line) => Str.includes(line)(earlier)),
    pointer: Str.includes(pointer)(earlier),
  }
}

/** What {@link listsEarlier} gives when every assertion holds. */
export const listedOnce = {
  once: true,
  inEarlier: true,
  lines: true,
  pointer: true,
}
