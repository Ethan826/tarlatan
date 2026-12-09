// Test helper (dogfood-33): the three launches that make a temporary
// directory (a Codex review, the Codex editor, Claude editing with test
// commands), each over the session harness with its scratch directory, a
// client starter that holds the client live or ends it as a test says,
// and readers of what the scratch directory holds.
import { expect } from "@effect/vitest"
import { Array as Arr, Deferred, Effect, Option, Stream } from "effect"
import { existsSync, readdirSync, realpathSync } from "node:fs"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import type {
  ClientLaunch,
  RunningClient,
  StartClient,
} from "../../src/runtime/client-launch.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import {
  codexEdit,
  codexOnlyClients,
  withScratch,
} from "./codex-editing-fixtures.ts"
import { afterImplement, implementerEdit } from "./handoff-steps.ts"
import type { Harness, HarnessOptions } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { testContext, testLayout } from "./test-launch-fixtures.ts"

/** One launch that makes a temporary directory, ready to run. */
export interface ScratchLaunch {
  /** The context the launch runs over. */
  readonly context: SessionContext
  /** The scratch directory its temporary directory is made in. */
  readonly scratch: string
  /** The client's script for a clean run. */
  readonly script: ClientScript
  /** Runs the launch over `context`. */
  readonly run: (context: SessionContext) => Effect.Effect<unknown, unknown>
}

/** A user of the temporary directory: its harness options and its setup. */
export interface ScratchUser {
  readonly name: string
  readonly options: Partial<HarnessOptions>
  readonly ready: (harness: Harness) => Effect.Effect<ScratchLaunch, unknown>
  /**
   * Whether the launch gives the client `TMPDIR` set to the directory:
   * the Codex review and the Codex editor do; Claude editing passes it to
   * its test commands instead (review mxggs2d8-338ifr, R1).
   */
  readonly setsTmpDir: boolean
}

/** A Codex session review after an implement. */
export const reviewUser: ScratchUser = {
  name: "a Codex review",
  options: { repository: true },
  setsTmpDir: true,
  ready: (harness) =>
    Effect.as(afterImplement(harness), {
      context: harness.context,
      scratch: `${harness.dir}/scratch`,
      script: codexReviewClean,
      run: (context) => review(context, { waive: true, attest: true }),
    }),
}

/** The Codex editor's implement. */
export const codexEditorUser: ScratchUser = {
  name: "the Codex editor",
  options: { repository: true, clients: codexOnlyClients },
  setsTmpDir: true,
  ready: (harness) =>
    Effect.andThen(
      opened(harness),
      Effect.sync(() => ({
        context: withScratch(harness),
        scratch: `${harness.dir}/scratch`,
        script: codexEdit,
        run: (context: SessionContext) => implement(context, { waive: true }),
      })),
    ),
}

/** Claude's implement with test commands. */
export const claudeTestsUser: ScratchUser = {
  name: "Claude editing with test commands",
  options: {},
  setsTmpDir: false,
  ready: (harness) =>
    Effect.andThen(
      opened(harness),
      Effect.sync(() => ({
        context: testContext(harness),
        scratch: testLayout(harness).scratchRoot,
        script: implementerEdit,
        run: (context: SessionContext) => implement(context, { waive: false }),
      })),
    ),
}

/** The three users of a launch's temporary directory. */
export const scratchUsers: ReadonlyArray<ScratchUser> = [
  reviewUser,
  codexEditorUser,
  claudeTestsUser,
]

/**
 * The temporary directories under `scratch`, by real path: every entry
 * but `removed`; none when the scratch directory was never made.
 */
export const temporaryDirectories = (scratch: string) =>
  existsSync(scratch)
    ? Arr.map(
        Arr.filter(readdirSync(scratch), (name) => name !== "removed"),
        (name) => `${realpathSync(scratch)}/${name}`,
      )
    : []

/** What `removed/` under `scratch` still holds; none when not there. */
export const leftUnderRemoved = (scratch: string) =>
  existsSync(`${scratch}/removed`) ? readdirSync(`${scratch}/removed`) : []

/** Asserts the directory is gone, not under `removed/`, and no warning. */
export const removedQuietly = (harness: Harness, launch: ScratchLaunch) => {
  expect(temporaryDirectories(launch.scratch)).toEqual([])
  expect(leftUnderRemoved(launch.scratch)).toEqual([])
  expect(harness.warned).toEqual([])
}

/** The warning a temporary directory left in place gives. */
export const leftWarning = (path: string) =>
  `tarlatan: left ${path} in place: the client may still be running`

/** `context` with its starter replaced by `start`. */
export const startingWith = (
  context: SessionContext,
  start: StartClient,
): SessionContext => ({
  ...context,
  capabilities: { ...context.capabilities, startClient: start },
})

/**
 * `context`'s own starter, with the running client changed by `change`:
 * the client still starts as the fake does.
 */
export const changedRun =
  (
    context: SessionContext,
    change: (running: RunningClient) => RunningClient,
  ): StartClient =>
  (launch) =>
    Effect.map(context.capabilities.startClient(launch), change)

/** A client held live: its stream and its exit never end. */
export const heldLive = (running: RunningClient): RunningClient => ({
  ...running,
  lines: Stream.never,
  exit: Effect.never,
})

/**
 * A starter that signals `started` with the launch, then runs `after` in
 * place of returning the client: `Effect.never` holds it inside the
 * start-time listing after spawn.
 */
export const startedThen =
  (
    started: Deferred.Deferred<ClientLaunch>,
    after: Effect.Effect<RunningClient>,
  ): StartClient =>
  (launch) =>
    Effect.andThen(Deferred.succeed(started, launch), after)

/** What the starter saw as a client started. */
export interface SeenAtStart {
  /** The `TMPDIR` the client was given, if any. */
  readonly tmpDir: string | undefined
  /** The temporary directories under the scratch directory then. */
  readonly present: ReadonlyArray<string>
}

/**
 * `context` with its starter recording, before it starts each client,
 * the client's `TMPDIR` and the temporary directories under `scratch`
 * (review W1): a case that expects the directory gone afterwards also
 * shows it existed while the client ran, so it fails where none is made.
 */
export const observingStarts = (context: SessionContext, scratch: string) => {
  const seen: Array<SeenAtStart> = []
  const start: StartClient = (launch) =>
    Effect.andThen(
      Effect.sync(() =>
        seen.push({
          tmpDir: launch.env.TMPDIR,
          present: temporaryDirectories(scratch),
        }),
      ),
      Effect.suspend(() => context.capabilities.startClient(launch)),
    )
  return { context: startingWith(context, start), seen }
}

/**
 * Asserts the one client started saw exactly one temporary directory and,
 * for a user whose launch sets it, `TMPDIR` equal to it; gives it.
 */
export const madeAtStart = (
  user: Pick<ScratchUser, "setsTmpDir">,
  seen: ReadonlyArray<SeenAtStart>,
): string => {
  expect(seen).toHaveLength(1)
  const [{ tmpDir, present } = { tmpDir: undefined, present: [] }] = seen
  expect(present).toHaveLength(1)
  const [made = ""] = present
  expectSeenBy(user, tmpDir, made)
  return made
}

/**
 * Asserts the client saw `made` (review mxggs2d8-338ifr, R1): its
 * `TMPDIR` is exactly `made` for the Codex review and the Codex editor;
 * Claude editing passes the directory to its test commands, not to the
 * client, so its client's `TMPDIR` is either unset or `made`.
 */
export const expectSeenBy = (
  user: Pick<ScratchUser, "setsTmpDir">,
  tmpDir: string | undefined,
  made: string,
) => {
  expect(made).not.toBe("")
  if (user.setsTmpDir) {
    expect(tmpDir).toBe(made)
  } else {
    expect([undefined, made]).toContain(tmpDir)
  }
}

/** The `TMPDIR` a launch was given; none when it had none. */
export const tmpDirIn = (launch: ClientLaunch | undefined) =>
  Option.flatMap(Option.fromNullishOr(launch), (given) =>
    Option.fromNullishOr(given.env.TMPDIR),
  )
