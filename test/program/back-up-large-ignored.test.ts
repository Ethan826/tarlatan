// `back-up` over a worktree with a large ignored tree (dogfood-15). On
// 2026-12-01 tarlatan's own dogfood-14 `back-up` was refused with
// `RestoreRefused`: the restore's pre-check lists the ignored files one by
// one (`ls-files --others --ignored --exclude-standard -z`), and with
// `node_modules` in the worktree the listing passed `execFile`'s 1 MiB
// default, which killed git. Here 10,000 ignored files with 100-byte
// names make that listing about 1.1 MiB, counted from the files on disk
// rather than through the git runner under test. The back-up runs that
// listing (the harness records it; the implement step before it does
// not), restores the open tree and leaves every ignored file in place.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { BackUpToOpen } from "../../src/domain/events.ts"
import { OpenNoAttempt } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import { restoreArgs } from "../../src/runtime/kept-ref-args.ts"
import { afterImplement } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { commandOf } from "./session-tracing.ts"

/** How many ignored files the worktree holds. */
const ignoredCount = 10_000

/** The length of each ignored file's name, in bytes. */
const nameLength = 100

/** The ignored directory, as in a JavaScript target. */
const ignoredDirectory = "node_modules"

/** `execFile`'s default output bound, which the listing must pass: 1 MiB. */
const execFileDefaultBytes = 1_048_576

/**
 * The `index`th ignored file's name: the index, zero-padded, filled out to
 * {@link nameLength} bytes.
 */
const ignoredName = (index: number) => String(index).padStart(nameLength, "x")

/**
 * Writes `.gitignore` and {@link ignoredCount} empty ignored files into the
 * worktree at `path`.
 */
const plantIgnoredTree = (path: string) => {
  writeFileSync(`${path}/.gitignore`, `${ignoredDirectory}/\n`)
  mkdirSync(`${path}/${ignoredDirectory}`)
  for (let index = 0; index < ignoredCount; index += 1)
    writeFileSync(`${path}/${ignoredDirectory}/${ignoredName(index)}`, "")
}

/**
 * The byte length of the restore's ignored listing over the planted tree,
 * counted from the files on disk, without git: each ignored file is listed
 * as `node_modules/<name>` and a NUL. Every name is ASCII, so a character
 * is a byte.
 */
const listingBytes = (path: string) =>
  readdirSync(`${path}/${ignoredDirectory}`).reduce(
    (total, name) => total + `${ignoredDirectory}/${name}`.length + 1,
    0,
  )

/**
 * Whether the restore ran its ignored-file listing through the harness's ref
 * runner.
 */
const listedIgnoredFiles = (harness: Harness) =>
  harness.refGitCalls.some(
    (invocation) =>
      commandOf(invocation).join("\0") === restoreArgs.ignoredFiles.join("\0"),
  )

const backUpPastOneMebibyte = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    plantIgnoredTree(path)
    expect(listingBytes(path)).toBeGreaterThan(execFileDefaultBytes)
    yield* afterImplement(harness)
    expect(listedIgnoredFiles(harness)).toBe(false)
    const result = yield* backUp(harness.context, {
      target: new BackUpToOpen(),
      keepCount: false,
      note: "Back to the open.",
      attest: true,
    })
    expect(listedIgnoredFiles(harness)).toBe(true)
    expect(result).toMatchObject({
      _tag: "BackedUp",
      target: new BackUpToOpen(),
    })
    expect(foldSession(yield* eventsOf(harness)).state).toBeInstanceOf(
      OpenNoAttempt,
    )
    expect(readdirSync(`${path}/${ignoredDirectory}`)).toHaveLength(
      ignoredCount,
    )
  })

describe("back-up over a worktree whose ignored listing passes 1 MiB", () => {
  it.effect(
    "passes the restore's pre-check, restores the open tree and keeps " +
      "every ignored file",
    () => withHarness({ repository: true }, backUpPastOneMebibyte),
    repositoryHarnessMillis,
  )
})
