// Shared steps of the `.agents/skills` link tests: the link's required target,
// a checkout arranged with or without it, and the verdict read from it.
import {
  existsSync,
  readdirSync,
  lstatSync,
  readlinkSync,
  mkdirSync,
  symlinkSync,
  mkdtempSync,
  rmSync,
} from "node:fs"
import { Array as Arr, Option, String, Effect } from "effect"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { tmpdir } from "node:os"

/** The link's name inside {@link agentsDirectory}. */
export const linkName = "skills"

/**
 * The link's required text: relative, from `.agents/` to the vendored copies.
 */
export const requiredTarget = "../.claude/skills"

/**
 * What `lstat` and `readlink` found: nothing, an entry that is not a link, or a
 * link and its text.
 */
type LinkReading =
  | { readonly kind: "absent" }
  | { readonly kind: "not a link" }
  | { readonly kind: "link"; readonly target: string }

/**
 * Reads the entry `name` of `directory` with `lstat`, and its text with
 * `readlink` when it is a link; never follows it. An entry is present
 * when the directory lists it, so a dangling link is still seen.
 */
export const readLink = (directory: string, name: string): LinkReading => {
  const path = `${directory}/${name}`
  if (!existsSync(directory) || !Arr.contains(readdirSync(directory), name))
    return { kind: "absent" }
  if (!lstatSync(path).isSymbolicLink()) return { kind: "not a link" }
  const text = strictUtf8(readlinkSync(path, { encoding: "buffer" }))
  return { kind: "link", target: Option.getOrElse(text, () => "<not UTF-8>") }
}

/** Why a reading is not the required link, or "ok". */
const linkVerdict = (reading: LinkReading): string => {
  if (reading.kind !== "link") return reading.kind
  if (String.startsWith("/")(reading.target)) return "absolute"
  return reading.target === requiredTarget
    ? "ok"
    : `points to ${reading.target}`
}

/**
 * The gate's verdict on the `skills` entry of the `.agents` directory
 * `directory`, read from disk: "ok" only for the required link. The
 * repository's own link and every mutant below go through this one
 * function.
 */
export const skillsLinkVerdict = (directory: string): string =>
  linkVerdict(readLink(directory, linkName))

/**
 * How a mutant checkout arranges its `.agents` directory, given the checkout's
 * root.
 */
export type Arrangement = (root: string) => void

/** Makes `root/.agents`, empty. */
export const agentsMade: Arrangement = (root) => {
  mkdirSync(`${root}/.agents`)
}

/**
 * Makes `root/.agents` and, in it, `skills` as a link whose text is `target`.
 */
export const linkedTo =
  (target: (root: string) => string): Arrangement =>
  (root) => {
    agentsMade(root)
    symlinkSync(target(root), `${root}/.agents/${linkName}`)
  }

/**
 * Runs the gate over a disposable checkout that holds the vendored
 * directory `.claude/skills` and whose `.agents` `arrange` makes, and
 * returns its verdict; the checkout is removed afterwards.
 */
export const verdictInCheckout = (
  arrange: Arrangement,
): Effect.Effect<string> =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-skills-link-`)),
    (root) =>
      Effect.sync(() => {
        mkdirSync(`${root}/.claude`)
        mkdirSync(`${root}/.claude/skills`)
        arrange(root)
        return skillsLinkVerdict(`${root}/.agents`)
      }),
    (root) =>
      Effect.sync(() => {
        rmSync(root, { recursive: true, force: true })
      }),
  )
