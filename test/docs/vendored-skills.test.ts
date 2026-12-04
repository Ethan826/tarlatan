// Pin for the skills vendored into .claude/skills/ (owner, 2026-11-29).
//
// Claude Code launched by tarlatan reads only project and local settings
// (owner ruling L03), so the house skills reach the implementer only as
// copies in the repository. Those copies are excluded from the prose gate
// and ESLint, since their own repository gates them; in exchange this test
// holds them byte for byte to .claude/skills/VENDORED.json, which names the
// source repository and commit and the SHA-256 of every file.
//
// Fact: every file under .claude/skills/ but the manifest is listed in it
// with its digest, and every listed file exists with that digest.
// Counterexamples it must fail: an edited vendored file, a file added
// beside them, a listed file removed. Blind spot: it cannot tell whether
// the manifest itself matches the source commit; refreshing the copies
// rewrites the manifest from `git archive` of the named commit. Files are
// read as UTF-8 text (every vendored file is text), and the digest is of
// that text's UTF-8 bytes, which equals the file's bytes for valid UTF-8.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Effect,
  Option,
  Order,
  Record as Rec,
  String,
} from "effect"
import { createHash } from "node:crypto"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs"
import { tmpdir } from "node:os"
import manifest from "../../.claude/skills/VENDORED.json"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"

/** The vendored skills directory, from the repository root. */
const skillsRoot = `${import.meta.dirname}/../../.claude/skills`

/** The manifest's file name inside the skills directory. */
const manifestName = "VENDORED.json"

/** The SHA-256 of a file's bytes, in hex. */
const digestOf = (path: string): string =>
  createHash("sha256").update(readFileSync(path, "utf8")).digest("hex")

/** Whether `path` is a directory, following symbolic links. */
const isDirectory = (path: string): boolean =>
  statSync(path, { bigint: false }).isDirectory()

/** Every file under `relativeDir` of the skills directory, as paths relative to the skills directory. */
const filesUnder = (relativeDir: string): ReadonlyArray<string> =>
  Arr.flatMap(readdirSync(`${skillsRoot}/${relativeDir}`), (name) => {
    const path = String.isEmpty(relativeDir) ? name : `${relativeDir}/${name}`
    return isDirectory(`${skillsRoot}/${path}`) ? filesUnder(path) : [path]
  })

/** Every file under the skills directory but the manifest. */
const presentFiles = (): ReadonlyArray<string> =>
  Arr.filter(filesUnder(""), (path) => path !== manifestName)

describe("vendored skills", () => {
  it("names a source repository and a full commit id", () => {
    expect(manifest.source).toBe("https://github.com/Ethan826/skills")
    expect(manifest.commit).toMatch(/^[0-9a-f]{40}$/)
  })

  it("lists exactly the files present, and never passes on an empty list", () => {
    const listed = Arr.sort(Rec.keys(manifest.files), Order.String)
    const present = Arr.sort(presentFiles(), Order.String)
    expect(Arr.isReadonlyArrayNonEmpty(listed)).toBe(true)
    expect(present).toEqual(listed)
  })

  it("holds every listed file to its recorded digest", () => {
    const actual = Rec.map(manifest.files, (_digest, path) =>
      digestOf(`${skillsRoot}/${path}`),
    )
    expect(actual).toEqual(manifest.files)
  })
})

// The link that brings the vendored skills to Codex (dogfood-9 owner
// ruling 6): Codex reads a repository's `.agents/skills`, not
// `.claude/skills`, so `.agents/skills` is a relative symbolic link to
// `../.claude/skills`, committed. Fact: the entry exists, is a link, and
// its text is exactly `../.claude/skills`. Counterexamples it must fail,
// each built on disk in a disposable checkout and judged by the same
// `skillsLinkVerdict` the gate applies to this repository (finding F8):
// no `.agents`, no entry, a directory in its place, an absolute link, and
// relative links elsewhere.

/** The directory that holds the link, from the repository root. */
const agentsDirectory = `${import.meta.dirname}/../../.agents`

/** The link's name inside {@link agentsDirectory}. */
const linkName = "skills"

/** The link's required text: relative, from `.agents/` to the vendored copies. */
const requiredTarget = "../.claude/skills"

/** What `lstat` and `readlink` found: nothing, an entry that is not a link, or a link and its text. */
type LinkReading =
  | { readonly kind: "absent" }
  | { readonly kind: "not a link" }
  | { readonly kind: "link"; readonly target: string }

/**
 * Reads the entry `name` of `directory` with `lstat`, and its text with
 * `readlink` when it is a link; never follows it. An entry is present
 * when the directory lists it, so a dangling link is still seen.
 */
const readLink = (directory: string, name: string): LinkReading => {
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
const skillsLinkVerdict = (directory: string): string =>
  linkVerdict(readLink(directory, linkName))

/** How a mutant checkout arranges its `.agents` directory, given the checkout's root. */
type Arrangement = (root: string) => void

/** Makes `root/.agents`, empty. */
const agentsMade: Arrangement = (root) => {
  mkdirSync(`${root}/.agents`)
}

/** Makes `root/.agents` and, in it, `skills` as a link whose text is `target`. */
const linkedTo =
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
const verdictInCheckout = (arrange: Arrangement): Effect.Effect<string> =>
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

describe("the .agents/skills link", () => {
  it("is a relative symbolic link to ../.claude/skills", () => {
    expect(readLink(agentsDirectory, linkName)).toEqual({
      kind: "link",
      target: requiredTarget,
    })
    expect(skillsLinkVerdict(agentsDirectory)).toBe("ok")
  })

  it("reaches the vendored manifest through the link", () => {
    expect(existsSync(`${agentsDirectory}/${linkName}/${manifestName}`)).toBe(
      true,
    )
  })

  it.effect(
    "passes the required link in a disposable checkout, so the mutants below fail for their own fault",
    () =>
      Effect.map(
        verdictInCheckout(linkedTo(() => requiredTarget)),
        (verdict) => {
          expect(verdict).toBe("ok")
        },
      ),
  )

  it.effect.each<{
    readonly mutant: string
    readonly arrange: Arrangement
    readonly verdict: string
  }>([
    {
      mutant: "no .agents directory",
      arrange: () => undefined,
      verdict: "absent",
    },
    { mutant: "no skills entry", arrange: agentsMade, verdict: "absent" },
    {
      mutant: "a directory in its place",
      arrange: (root) => {
        agentsMade(root)
        mkdirSync(`${root}/.agents/${linkName}`)
      },
      verdict: "not a link",
    },
    {
      mutant: "an absolute link",
      arrange: linkedTo((root) => `${root}/.claude/skills`),
      verdict: "absolute",
    },
    {
      mutant: "a link elsewhere",
      arrange: linkedTo(() => "../skills"),
      verdict: "points to ../skills",
    },
    {
      mutant: "a link with a trailing slash",
      arrange: linkedTo(() => "../.claude/skills/"),
      verdict: "points to ../.claude/skills/",
    },
  ])("fails the mutant on disk: $mutant", ({ arrange, verdict }) =>
    Effect.map(verdictInCheckout(arrange), (found) => {
      expect(found).toBe(verdict)
    }),
  )
})
