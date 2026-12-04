// Test helper for the output bound tests (dogfood-15): a script that
// prints far past `execFile`'s 1 MiB default on one stream and exits 5,
// recording to a file a TERM it receives and how its writer ended. A
// writer killed by SIGPIPE, because a pipe was closed early, records 141
// (128 + 13). The script runs `head` by absolute path, since a test may
// give it a PATH holding only its own directory.
import { Effect } from "effect"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"

/** 4 MiB and one byte: four times `execFile`'s default bound, and not a
 * multiple of a pipe's chunk. */
export const loudBytes = 4 * 1_048_576 + 1

/** The exit code every loud script ends with. */
export const loudExit = 5

/** What the record holds after a run in which nothing signaled the script and
 * its writer finished. */
export const cleanRecord = "writer 0\n"

/** The stream a loud script prints on. */
export type LoudStream = "stdout" | "stderr"

/**
 * Runs `use` with a fresh temporary directory, removed afterwards. Every
 * process its test starts has ended by then, since each start resolves
 * only on the child's `close`.
 */
export const withTemporaryDirectory = <A, E>(
  use: (dir: string) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-loud-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

/** The record file of the loud script in `dir`. */
export const recordOf = (dir: string) => `${dir}/record`

/** What the record in `dir` holds; empty when nothing was recorded. */
export const recorded = (dir: string) =>
  existsSync(recordOf(dir)) ? readFileSync(recordOf(dir), "utf8") : ""

/**
 * The text of a script that records a TERM to `record`, writes `bytes`
 * zero bytes to `stream`, records how the writer ended, and exits
 * {@link loudExit}.
 */
export const loudScript = (record: string, bytes: number, stream: LoudStream) =>
  [
    "#!/bin/sh",
    `trap 'echo TERM >> "${record}"' TERM`,
    `/usr/bin/head -c ${String(bytes)} ` +
      `/dev/zero${stream === "stderr" ? " >&2" : ""}`,
    `echo "writer $?" >> "${record}"`,
    `exit ${String(loudExit)}`,
    "",
  ].join("\n")

/** Writes an executable script named `name` with `text` into `<dir>/bin`, and
 * returns `<dir>/bin`. */
export const binWith = (dir: string, name: string, text: string) => {
  if (!existsSync(`${dir}/bin`)) mkdirSync(`${dir}/bin`)
  writeFileSync(`${dir}/bin/${name}`, text)
  chmodSync(`${dir}/bin/${name}`, 0o755)
  return `${dir}/bin`
}

/** Writes the loud script for `stream` as `<dir>/bin/<name>` and returns
 * `<dir>/bin`. */
export const loudBin = (
  dir: string,
  name: string,
  stream: LoudStream,
  bytes = loudBytes,
) => binWith(dir, name, loudScript(recordOf(dir), bytes, stream))

/**
 * The time budget, in milliseconds, of every test that starts a loud
 * script or a fake program (dogfood-6e, owner ruling of 2026-11-27). They
 * claim nothing about speed. What it bounds: each test starts one `sh`
 * script, which runs one `head` writing about 4 MiB (64 MiB and one byte
 * for the listing's production bound), or one `cat` of a file of about
 * 4 MiB, and no git and no `ps`. Idle duration: not yet measured by the
 * coordinator.
 */
export const loudMillis = 30_000
