// Files the log records by path and SHA-256 (plan "Write protocol"): a
// record whose file is missing or whose hash no longer matches makes the
// session close-only. These reads check the hash before anything uses
// the file.
import { Effect } from "effect"
import { type StateFiles } from "../runtime/state-files.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import { type StateFileFailed } from "../runtime/state-file-failure.ts"
import { strictText } from "./client-output.ts"
import type { SessionContext } from "./session-context.ts"
import { RecordedFileChanged } from "./session-errors.ts"

/** What reading a recorded file needs: the state files' read. */
export interface RecordedFileReader {
  readonly capabilities: { readonly stateFiles: Pick<StateFiles, "read"> }
}

/**
 * The SHA-256 of the file at a path, as 64 lower-case hexadecimal digits,
 * or the failure to read it. The integrity checks judge a recorded file
 * by this alone, so a reader may keep the digest of a path and never its
 * bytes (dogfood-14 review 3 F3).
 */
export interface RecordedDigests {
  /** The SHA-256 of the file at `path`; fails when it cannot be read. */
  readonly digestOf: (path: string) => Effect.Effect<string, StateFileFailed>
}

/**
 * The digests of the files `context` reads: each file read whole, hashed, and
 * its bytes dropped.
 */
export const digestsOf = (context: RecordedFileReader): RecordedDigests => ({
  digestOf: (path) =>
    Effect.map(context.capabilities.stateFiles.read(path), sha256Of),
})

/**
 * Whether the file at `path` has SHA-256 `sha256` by `digests`; an unreadable
 * file is not intact.
 */
export const fileIntact = (
  digests: RecordedDigests,
  path: string,
  sha256: string,
) =>
  Effect.match(digests.digestOf(path), {
    onFailure: () => false,
    onSuccess: (digest) => digest === sha256,
  })

/**
 * The recorded file at `path` as strict UTF-8 text. Fails with
 * {@link RecordedFileChanged} when it is missing or its hash is not
 * `sha256`, and with `FileNotUtf8` when its bytes are not UTF-8 (review
 * finding R04). A read that fails for any other reason keeps its own
 * `StateFileFailed`: the file was not judged, so it is a failure and not
 * a refusal (review item R01).
 */
export const recordedText = (
  context: SessionContext,
  path: string,
  sha256: string,
) =>
  Effect.gen(function* () {
    const read = yield* context.capabilities.stateFiles.readIfPresent(path)
    const bytes = yield* Effect.fromOption(
      read,
      () => new RecordedFileChanged({ path }),
    )
    if (sha256Of(bytes) !== sha256)
      return yield* new RecordedFileChanged({ path })
    return yield* strictText(path, bytes)
  })
