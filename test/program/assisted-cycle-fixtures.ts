// Shared steps of the assisted-cycle tests: the cycle itself, run once
// over a real repository with fake clients, the review argv a launch should
// have had, and readers of the recorded files and launches.
// Split from assisted-cycle.test.ts; its full header is in
// assisted-cycle-batches.test.ts.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import type { Revision } from "../../src/domain/ids.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import {
  codexReviewArgv,
  verifiedReviewProfile,
} from "../../src/domain/profiles.ts"
import { reviewBrief, snapshotCoverage } from "../../src/format/brief.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { corrected, finished, implemented, reviewed } from "./handoff-steps.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** The text of a recorded file. */
export const text = (path: string) => readFileSync(path, "utf8")

/** The first value of a list, which the test requires. */
export const first = <A>(values: ReadonlyArray<A>) =>
  Effect.fromOption(Arr.head(values))

/** Runs the whole cycle and returns the launches' count after each command. */
export const cycle = (harness: Harness) =>
  Effect.gen(function* () {
    const launched: Array<number> = []
    const after = () => launched.push(harness.client.launches.length)
    yield* opened(harness)
    after()
    expect((yield* implemented(harness)).outcome).toEqual(new Success())
    after()
    expect((yield* reviewed(harness)).outcome).toEqual(new ChangesRequested())
    after()
    expect((yield* corrected(harness)).outcome).toEqual(new Success())
    after()
    expect((yield* reviewed(harness, codexReviewClean)).outcome).toEqual(
      new Success(),
    )
    after()
    const closed = yield* finished(harness)
    after()
    return { launched, closed }
  })

/**
 * The review argv for `tree`, the previous handoff, the launch's
 * final-message file and its rendered profile `permissions` (dogfood-33),
 * with the Codex review brief.
 */
export const reviewArgv = (input: {
  readonly task: string
  readonly base: Revision
  readonly tree: Revision
  readonly handoff: string
  readonly lastMessageFile: string
  readonly permissions: ReadonlyArray<string>
}) =>
  codexReviewArgv({
    brief: reviewBrief({
      task: input.task,
      rulings: [],
      tree: input.tree,
      baseRevision: input.base,
      changedPaths: [
        { status: "M", source: Option.none(), path: "greeting.txt" },
      ],
      lastHandoff: input.handoff,
      coverage: snapshotCoverage,
      client: Clients.Codex,
    }),
    lastMessageFile: input.lastMessageFile,
    model: verifiedReviewProfile.model,
    permissions: input.permissions,
  })

/** Where a review argv's profile arguments start: after `-c` approval. */
const permissionsFrom = 4

/** How many profile arguments a review argv holds: three `-c` pairs. */
const permissionsLength = 6

/**
 * The profile arguments the launch at `index` was given, which name its
 * temporary directory; the argv's whole bytes are checked against
 * independently written ones in `test/program/review-tmpdir-argv.test.ts`.
 */
export const permissionsOf = (harness: Harness, index: number) =>
  Option.match(Arr.get(harness.client.launches, index), {
    onNone: (): ReadonlyArray<string> => [],
    onSome: (launch) =>
      Arr.take(Arr.drop(launch.argv, permissionsFrom), permissionsLength),
  })

/**
 * The final-message file a launch's argv names: before the `--` that precedes
 * the brief (dogfood-9).
 */
export const lastMessageOf = (harness: Harness, index: number) =>
  Option.getOrElse(
    Option.flatMap(Arr.get(harness.client.launches, index), (launch) =>
      Arr.get(launch.argv, launch.argv.length - lastMessageFromEnd),
    ),
    () => "",
  )

/**
 * The final-message file's place in a review argv, counted from its end: before
 * `--` and the brief.
 */
const lastMessageFromEnd = 3
