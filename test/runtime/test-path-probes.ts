// Test helper for `inspectTestFile`'s order of reads (C1; the
// coordinator's C1 of round 1): probes that read the disk as `diskProbe`
// does, but whose realpath first runs lstat itself and goes on only when
// a regular file is there, recording any other call as a violation. Bun's
// `realpathSync` blocks on a FIFO, so a check that took the real path
// before the lstat of every prefix would hang a test that used the disk
// probe; with these the call is recorded and the test fails at once.
import { Option } from "effect"
import { diskProbe, type PathProbe } from "../../src/runtime/test-paths.ts"

/** A guarded probe and the paths its realpath was asked for that were not
 * regular files. */
export interface GuardedProbe {
  readonly probe: PathProbe
  readonly violations: Array<string>
}

/** A guarded probe that also records every call, in order. */
export interface RecordingProbe extends GuardedProbe {
  readonly calls: Array<string>
}

/** A fresh {@link GuardedProbe} over the disk. */
export const guardedProbe = (): GuardedProbe => {
  const violations: Array<string> = []
  const probe: PathProbe = {
    entryAt: diskProbe.entryAt,
    realPath: (path) => {
      const entry = diskProbe.entryAt(path)
      if (Option.isSome(entry) && entry.value.file)
        return diskProbe.realPath(path)
      violations.push(path)
      return Option.none()
    },
  }
  return { probe, violations }
}

/** A fresh {@link RecordingProbe} over the disk. */
export const recordingProbe = (): RecordingProbe => {
  const guarded = guardedProbe()
  const calls: Array<string> = []
  const probe: PathProbe = {
    entryAt: (path) => {
      calls.push(`lstat ${path}`)
      return guarded.probe.entryAt(path)
    },
    realPath: (path) => {
      calls.push(`realpath ${path}`)
      return guarded.probe.realPath(path)
    },
  }
  return { probe, calls, violations: guarded.violations }
}
