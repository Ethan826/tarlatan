// Decoder for `git rev-parse --show-ref-format` (git-rev-parse(1); review
// 3 F3, dogfood-8a2 review F3C): git prints the ref storage format it uses
// on one line. A git that predates the option, such as 2.43, echoes the
// unrecognized argument and exits 0, so the decoder accepts only a known
// format name on exactly one line; anything else, an echoed argument or an
// unknown name, decodes to none, which means the probe is unsupported.
import { Array as Arr, Option } from "effect"
import {
  filesRefStorage,
  type KnownRefStorage,
  reftableRefStorage,
} from "../domain/kept-ref-reading.ts"

/** The byte that ends the format's line. */
const lineEnd = "\n"

/** The formats git can answer with. */
const knownStorages: ReadonlyArray<KnownRefStorage> = [
  filesRefStorage,
  reftableRefStorage,
]

/**
 * Decodes `--show-ref-format`'s stdout: `files\n` is `files` and
 * `reftable\n` is `reftable`. Any other output, such as the echoed
 * `--show-ref-format\n` of a git that does not know the option, an
 * unknown name, a missing newline or a second line, is none: the caller
 * then learns the storage another way.
 */
export const decodeRefFormat = (
  output: string,
): Option.Option<KnownRefStorage> =>
  Arr.findFirst(knownStorages, (name) => output === `${name}${lineEnd}`)
