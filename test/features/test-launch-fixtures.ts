// Shared values of the test-launch tests: a home, linked and aliased paths,
// paths as written, identity lookups (by text, none), and the paths of a
// valid launch.
// Split from test-launch.test.ts; its full header is in
// test-launch-cache-roots.test.ts.
import { Record, Option } from "effect"
import { type RealPathLookup } from "../../src/features/test-launch-paths.ts"
import { type IdentityLookup } from "../../src/domain/path-containment.ts"

export const home = "/Users/o"

/**
 * A lookup over a table of links: a path resolves to its entry, else to itself.
 */
export const linking =
  (links: Readonly<Record<string, string>>): RealPathLookup =>
  (path) =>
    Option.some(links[path] ?? path)

export const asWritten = linking({})

/**
 * Every text an identity was handed out for, its index the inode: one text, one
 * identity.
 */
const identified: Array<string> = []

/** The inode of a text, handed out on first use. */
const inodeOf = (text: string): number => {
  const found = identified.indexOf(text)
  if (found >= 0) return found
  identified.push(text)
  return identified.length - 1
}

/**
 * An identity lookup in which every path exists and two paths are one
 * entry when `spelled` gives them one text: by default only equal texts
 * are, so containment by identity adds nothing to containment by text.
 */
export const byText =
  (spelled: (path: string) => string = (path) => path): IdentityLookup =>
  (path) =>
    Option.some({ device: 1n, inode: BigInt(inodeOf(spelled(path))) })

/** An identity lookup in which nothing exists: only text decides. */
export const noIdentity: IdentityLookup = () => Option.none()

/**
 * The spelling that rewrites the prefix `alias` to `target`, as macOS's Data
 * volume does.
 */
export const aliasing =
  (alias: string, target: string) =>
  (path: string): string =>
    path === alias || path.startsWith(`${alias}/`)
      ? `${target}${path.slice(alias.length)}`
      : path

export const valid = {
  protectedPaths: {
    Node: "/opt/homebrew/Cellar/node/26.6.0/bin/node",
    "tl-test's script": "/Users/o/tarlatan/src/facade/tl-test.ts",
    "tarlatan's root": "/Users/o/tarlatan",
    "the state directory": "/Users/o/state",
  },
  tarlatanRoot: "/Users/o/tarlatan",
  scratchRoot: "/Users/o/.tarlatan/scratch",
  worktree: "/Users/o/wt/dogfood",
  stateDir: "/Users/o/state",
  writablePaths: ["/Users/o/.cache/bun"],
  clientArea: "/private/tmp/claude-501",
  identityOf: byText(),
}
