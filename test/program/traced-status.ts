// A status context that keeps every read of the state directory's files
// it makes, for tests that count how often one file is read (F2 of review
// mxgu14uj-is0agc; dogfood-54 ruling 7).
import type { StatusContext } from "../../src/program/status-context.ts"
import type { Harness } from "./session-harness-types.ts"

/**
 * `harness`'s status context with every state-file read kept in `reads`
 * as `read <path>` or `readIfPresent <path>`, and, since dogfood-54, every
 * read of a regular file in the state directory, which the finding ledger
 * makes once for each handoff it needs, as `readRegularFile <path>`.
 */
export const tracedStatus = (
  harness: Harness,
  reads: Array<string>,
): StatusContext => {
  const { capabilities } = harness.status
  const { stateFiles, stateDirectory } = capabilities
  return {
    ...harness.status,
    capabilities: {
      ...capabilities,
      stateFiles: {
        read: (path) => {
          reads.push(`read ${path}`)
          return stateFiles.read(path)
        },
        readIfPresent: (path) => {
          reads.push(`readIfPresent ${path}`)
          return stateFiles.readIfPresent(path)
        },
      },
      stateDirectory: {
        ...stateDirectory,
        files: {
          ...stateDirectory.files,
          readRegularFile: (path) => {
            reads.push(`readRegularFile ${path}`)
            return stateDirectory.files.readRegularFile(path)
          },
        },
      },
    },
  }
}
