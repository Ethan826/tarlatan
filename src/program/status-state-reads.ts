// What production `status` and `next` read of the state directory, read
// only: the state files, lstat's answer for a findings file, and since
// dogfood-54 the reads `tl account` makes (names, lstat, and regular files
// read without blocking or following a link), which the finding ledger is
// read through (ruling 9).
import { regularFilePresent } from "../runtime/file-presence.ts"
import { stateFiles } from "../runtime/state-files.ts"
import { accountStateFiles } from "./production-account.ts"
import type { StatusCapabilities } from "./status-context.ts"

/** The state directory's reads for status's context over `stateDir`. */
export const statusStateReads = (
  stateDir: string,
): Pick<
  StatusCapabilities,
  "stateFiles" | "regularFilePresent" | "stateDirectory"
> => ({
  stateFiles,
  regularFilePresent,
  stateDirectory: { files: accountStateFiles, stateDir },
})
