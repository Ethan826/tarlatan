// Shared step of the snapshot tests over real repositories: the listing of a
// tree.
import { Revision } from "../../src/domain/ids.ts"
import { git } from "../runtime/git-repo.ts"
import { type Setting } from "./snapshot-setting.ts"

/** The staged tree's listing, `<mode> <type> <object>\t<path>` per line. */
export const listing = (setting: Setting, tree: Revision) =>
  git(setting.identity.path, "ls-tree", "-r", tree)
