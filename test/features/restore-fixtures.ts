// Shared values of the restore tests: a blob and a file name in its composed
// and decomposed Unicode forms.
import { Revision } from "../../src/domain/ids.ts"
import { type TreeEntry, TreeEntryTypes } from "../../src/domain/attributes.ts"

export const blobA = Revision.make("a".repeat(40))

/** `é` composed: U+00E9. */
export const composedE = "é"

/** `é` decomposed: `e` and U+0301 COMBINING ACUTE ACCENT. */
export const decomposedE = "é"

/** A regular file entry at `path` holding `object`. */
export const file = (
  path: string,
  object = blobA,
  mode = "100644",
): TreeEntry => ({
  mode,
  type: TreeEntryTypes.Blob,
  object,
  path,
})
