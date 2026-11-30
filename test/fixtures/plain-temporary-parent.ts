// The parent of a test's temporary directory when the test compares the
// owner's login line with a literal that writes each path bare
// (dogfood-9b finding F1): the line single-quotes a path that holds a
// character a shell interprets, so a `TMPDIR` with a space would fail
// such a literal although the line is correct. The canonical temporary
// directory is used when `shellWord` leaves it as it is; otherwise the
// canonical `/tmp`, whose path is plain on every POSIX system.
import { realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import { shellWord } from "../../src/format/shell-word.ts"

/** The POSIX temporary directory, the fallback when `TMPDIR` needs quoting. */
const posixTemporary = "/tmp"

/** Whether `path` is one shell word as it is, so the login line writes it bare. */
const isPlain = (path: string) => shellWord(path) === path

/**
 * A canonical directory to make temporary directories in, whose path
 * needs no shell quoting: the temporary directory when it is plain,
 * otherwise `/tmp`.
 */
export const plainTemporaryParent = (): string => {
  const preferred = realpathSync(tmpdir())
  return isPlain(preferred) ? preferred : realpathSync(posixTemporary)
}
