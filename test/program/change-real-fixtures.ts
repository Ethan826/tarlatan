// Shared steps of the real-repository `tl change` tests (dogfood-22): the
// change's context over a session harness, the command run with a note,
// a refusal's reasons, the session's events of a kind, files written into
// the worktree, and the test's own `git diff-tree` run, whose stdout is
// kept as the bytes git printed.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { TextDecoder } from "node:util"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import {
  ChangeRecorded,
  type ProjectLog,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { KeptAtChange } from "../../src/domain/kept-points.ts"
import { changeGitWith } from "../../src/program/change-git.ts"
import { type ChangeContext, logChange } from "../../src/program/change.ts"
import { startGitBytes } from "../../src/runtime/git.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import { tmpdirVariables } from "../runtime/git-temporary-directory-fixture.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** `tl change`'s context over the harness's capabilities and real git. */
export const changeContextOf = (harness: Harness): ChangeContext => {
  const capabilities = harness.context.capabilities
  return {
    capabilities: {
      log: capabilities.log,
      lock: capabilities.lock,
      stateFiles: capabilities.stateFiles,
      newId: capabilities.newId,
      checkWorktree: capabilities.checkWorktree,
      handoffGit: capabilities.handoffGit,
      keeper: capabilities.keeper,
      readRegularFile: capabilities.readRegularFile,
      changeGit: changeGitWith(startGitBytes)(emptyHome),
    },
    settings: { stateDir: harness.context.settings.stateDir },
  }
}

/** `tl change --by owner --note <note>` over the harness. */
export const changedBy = (harness: Harness, note = "Edited by hand.") =>
  logChange(changeContextOf(harness), { by: ChangeAuthors.Owner, note })

/**
 * What the repository and the state directory held when the change's
 * batch reached the log's append (F4 of review mxbokj7h-fa2gsv): the
 * change ref's tree, as the test's own `git rev-parse` reads it (empty
 * when it does not resolve), and the SHA-256 of the file at the recorded
 * `patchFile`, none when it is absent.
 */
export interface AtAppend {
  readonly change: ChangeRecorded
  readonly refTree: string
  readonly patchDigest: Option.Option<string>
}

/**
 * `tl change --by owner --note <note>` over the harness, with every
 * `ChangeRecorded` batch observed at the append's entry, before the log
 * is written, into `seen`.
 */
export const changedObserving = (
  harness: Harness,
  seen: Array<AtAppend>,
  note = "Edited by hand.",
) => {
  const context = changeContextOf(harness)
  const log = context.capabilities.log
  const observed: ProjectLog = {
    readFrom: log.readFrom,
    append: (expected, events) =>
      Effect.andThen(
        Effect.sync(() => {
          Arr.filter(events, Schema.is(ChangeRecorded)).forEach((change) => {
            seen.push(atAppend(harness, change))
          })
        }),
        log.append(expected, events),
      ),
  }
  return logChange(
    { ...context, capabilities: { ...context.capabilities, log: observed } },
    { by: ChangeAuthors.Owner, note },
  )
}

/** The ref and the patch file of `change` as they are now. */
const atAppend = (harness: Harness, change: ChangeRecorded): AtAppend => ({
  change,
  refTree: changeRefTree(harness, change),
  patchDigest: existsSync(change.patchFile)
    ? Option.some(sha256Of(readFileSync(change.patchFile)))
    : Option.none(),
})

/** The tree of `change`'s ref, read by the test's own git; empty if none. */
export const changeRefTree = (harness: Harness, change: ChangeRecorded) =>
  new TextDecoder("utf-8", { fatal: false, ignoreBOM: true })
    .decode(
      gitBytesByTest(harness, [
        "rev-parse",
        "--verify",
        "--quiet",
        `refs/tarlatan/${change.sessionId}/${change.opId}/change^{tree}`,
      ]),
    )
    .trim()

/** The SHA-256 of `bytes`, in lowercase hexadecimal. */
export const sha256Of = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex")

/** The reasons of the `CommandRefused` `effect` fails with. */
export const reasonsOf = (effect: Effect.Effect<unknown, unknown>) =>
  Effect.map(
    Effect.flatMap(
      Effect.flip(effect),
      Schema.decodeUnknownEffect(
        Schema.Struct({ reasons: Schema.Array(Schema.Unknown) }),
      ),
    ),
    (refused) => refused.reasons,
  )

/** Every `ChangeRecorded` in the log, in order. */
export const changesLogged = (harness: Harness) =>
  Effect.map(eventsOf(harness), Arr.filter(Schema.is(ChangeRecorded)))

/** Every `SnapshotKept(KeptAtChange)` in the log, in order. */
export const changesKept = (harness: Harness) =>
  Effect.map(
    eventsOf(harness),
    Arr.filter(
      (event): event is SnapshotKept =>
        Schema.is(SnapshotKept)(event) && Schema.is(KeptAtChange)(event.point),
    ),
  )

/** Writes `content` at `path` under the worktree, making its directories. */
export const written = (
  harness: Harness,
  path: string,
  content: string | Uint8Array,
) => {
  const full = `${harness.worktree.path}/${path}`
  const parent = full.slice(0, full.lastIndexOf("/"))
  if (!existsSync(parent)) mkdirSync(parent, 0o755)
  writeFileSync(full, content)
}

/** How long the test's own git run may take, in milliseconds. */
const gitMillis = 30_000

/**
 * The environment of the test's own git run: no global or system config,
 * and `TMPDIR`, as tarlatan's own git runs get it (dogfood-50 ruling 4).
 */
export const testGitEnvironment = {
  PATH: "/usr/bin:/bin",
  HOME: emptyHome,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  ...tmpdirVariables(),
}

/** The test's own git run in the worktree, its stdout as bytes. */
export const gitBytesByTest = (harness: Harness, args: ReadonlyArray<string>) =>
  spawnSync("git", args, {
    cwd: harness.worktree.path,
    env: testGitEnvironment,
    timeout: gitMillis,
  }).stdout

/**
 * `git diff-tree -r -p --binary --no-renames <from> <to>` run by the test
 * in the worktree, with no global or system configuration, its stdout as
 * the bytes git printed.
 */
export const patchByTest = (harness: Harness, from: string, to: string) =>
  gitBytesByTest(harness, [
    "diff-tree",
    "-r",
    "-p",
    "--binary",
    "--no-renames",
    from,
    to,
  ])

/** Whether `bytes` holds `part` somewhere, byte for byte. */
export const holdsBytes = (bytes: Uint8Array, part: Uint8Array) =>
  listed(bytes).includes(listed(part))

/** `bytes` as decimal numbers between commas, so a match aligns on bytes. */
const listed = (bytes: Uint8Array) => `,${Array.from(bytes).join(",")},`
