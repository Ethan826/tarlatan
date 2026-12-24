import { Record } from "effect"
import { tmpdir } from "node:os"

/** The expected contribution of the current POSIX temporary directory. */
export const tmpdirVariables = (): Readonly<Record<string, string>> => {
  const directory = tmpdir()
  return directory.startsWith("/") ? { TMPDIR: directory } : Record.empty()
}

/** The expected `TMPDIR` lines in output from `env`. */
export const tmpdirLines = () =>
  Object.entries(tmpdirVariables()).map(([name, value]) => `${name}=${value}`)
