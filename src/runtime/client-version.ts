// The client version read for the version pins (plan "Injected
// capabilities"; decision P4): `<client> --version`, run with an explicit
// environment and directory, nothing inherited. The executable is the
// client's name, resolved on the given environment's PATH. The output is
// returned raw, whatever the exit code; Format decodes it and Features
// compares it with the pin. Both pipes are read to their end and only a
// bounded prefix is kept (dogfood-15): output past the bound fails the
// read, and the client is never signaled.
import { Effect, Option } from "effect"
import { spawn } from "node:child_process"
import type { Client } from "../domain/clients.ts"
import { ClientStartFailed } from "../domain/process.ts"
import { type DrainedChild, drainChild, drainedStdio, endingOf, lenientUtf8, overflowed } from "./child-output.ts"

/** What a finished version command printed and its exit code. */
export interface VersionOutput {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/**
 * Reads one client's version. Succeeds with any exit code; fails with
 * {@link ClientStartFailed} only when the client could not start, printed
 * more than the bound, or a signal ended it. Program builds it with
 * {@link readClientVersionWith}.
 */
export type ReadClientVersion = (client: Client) => Effect.Effect<VersionOutput, ClientStartFailed>

/** Where and with what environment the version command runs. */
export interface VersionContext {
  readonly cwd: string
  /** The command's entire environment; its PATH resolves the client. */
  readonly env: Readonly<Record<string, string>>
}

/** The argument that asks a client for its version. */
export const versionArgs = ["--version"] as const

/**
 * The most bytes of stdout, and of stderr, kept: 1 MiB, the bound
 * `execFile` applied before dogfood-15, far above a version line. A memory
 * bound only: more is read and dropped, and the read then fails (owner
 * ruling 3).
 */
export const maxVersionBytes = 1_048_576

/**
 * Runs `<client> --version` in `cwd` with exactly `env`, keeping at most
 * `maxBytes` of each stream, read as UTF-8 with any invalid bytes
 * replaced. A client that prints more than `maxBytes` on either stream
 * runs to its own end and the read fails with a reason naming the bound.
 */
export const readClientVersionWithin =
  (maxBytes: number) =>
  ({ cwd, env }: VersionContext): ReadClientVersion =>
  (client) =>
    Effect.flatMap(
      Effect.mapError(
        drainChild(() => spawn(client, versionArgs, { cwd, env, stdio: drainedStdio }), Option.some(maxBytes)),
        (failure) => notRun(client, failure.reason),
      ),
      versionOutcome(client, maxBytes),
    )

/** {@link readClientVersionWithin} {@link maxVersionBytes}: the read Program uses. */
export const readClientVersionWith = readClientVersionWithin(maxVersionBytes)

/** A finished read as a {@link VersionOutput}, or a failure when it passed the bound or did not exit. */
const versionOutcome = (client: Client, maxBytes: number) => (child: DrainedChild) => {
  const stderr = lenientUtf8(child.stderr.kept)
  if (overflowed(child))
    return Effect.fail(notRun(client, `${client} printed more than the ${String(maxBytes)} bytes kept and ${endingOf(child)}`))
  return Option.match(child.code, {
    onNone: () => Effect.fail(notRun(client, `${client} ${endingOf(child)}\n${stderr}`)),
    onSome: (exitCode) => Effect.succeed({ exitCode, stdout: lenientUtf8(child.stdout.kept), stderr }),
  })
}

/** The failure for a client read that did not run to a usable end. */
const notRun = (client: Client, reason: string) => new ClientStartFailed({ argv: [client, ...versionArgs], reason })
