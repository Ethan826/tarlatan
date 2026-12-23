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
import { describe, it, expect } from "@effect/vitest"
import manifest from "../../.claude/skills/VENDORED.json"
import bundle from "../../.claude/skills/effect-v4/lint/bundle.json"
import { Array as Arr, Record as Rec, Order, Effect, String } from "effect"
import { existsSync, readFileSync, statSync, readdirSync } from "node:fs"
import { createHash } from "node:crypto"
import {
  linkName,
  linkedTo,
  readLink,
  requiredTarget,
  skillsLinkVerdict,
  verdictInCheckout,
} from "./vendored-skills-link-fixtures.ts"

/** The vendored skills directory, from the repository root. */
const skillsRoot = `${import.meta.dirname}/../../.claude/skills`

/** The manifest's file name inside the skills directory. */
const manifestName = "VENDORED.json"

/** Skills v5.0.0, the commit vendored by dogfood-49b2. */
const v5Commit = "b04148ee01b07596017ea7a376387199a8fd93ae"

/** The files of the three skill directories at v5.0.0. */
const v5FileCount = 35

/** The lint bundle's directory inside the skills directory. */
const bundleDirectory = "effect-v4/lint"

/** The SHA-256 of a file's bytes, in hex. */
const digestOf = (path: string): string =>
  createHash("sha256").update(readFileSync(path, "utf8")).digest("hex")

/** Whether `path` is a directory, following symbolic links. */
const isDirectory = (path: string): boolean =>
  statSync(path, { bigint: false }).isDirectory()

/**
 * Every file under `relativeDir` of the skills directory, as paths relative to
 * the skills directory.
 */
const filesUnder = (relativeDir: string): ReadonlyArray<string> =>
  Arr.flatMap(readdirSync(`${skillsRoot}/${relativeDir}`), (name) => {
    const path = String.isEmpty(relativeDir) ? name : `${relativeDir}/${name}`
    return isDirectory(`${skillsRoot}/${path}`) ? filesUnder(path) : [path]
  })

/** Every file under the skills directory but the manifest. */
const presentFiles = (): ReadonlyArray<string> =>
  Arr.filter(filesUnder(""), (path) => path !== manifestName)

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

describe("vendored skills", () => {
  it("names a source repository and a full commit id", () => {
    expect(manifest.source).toBe("https://github.com/Ethan826/skills")
    expect(manifest.commit).toMatch(/^[0-9a-f]{40}$/)
  })

  it(
    "lists exactly the files present, " + "and never passes on an empty list",
    () => {
      const listed = Arr.sort(Rec.keys(manifest.files), Order.String)
      const present = Arr.sort(presentFiles(), Order.String)
      expect(Arr.isReadonlyArrayNonEmpty(listed)).toBe(true)
      expect(present).toEqual(listed)
    },
  )

  it("holds every listed file to its recorded digest", () => {
    const actual = Rec.map(manifest.files, (_digest, path) =>
      digestOf(`${skillsRoot}/${path}`),
    )
    expect(actual).toEqual(manifest.files)
  })

  // Dogfood-49b2 (owner, 2026-12-21; test fact 6): the copies are skills
  // v5.0.0, whose 35 files include the lint bundle, and the bundle's own
  // manifest, which eslint.rules.recursion.js verifies before it loads the
  // recursion rule, lists each runtime file with the digest pinned here.
  // Counterexamples: another commit; a bundle file missing from the pin; a
  // bundle manifest whose digests differ from the pinned files.
  it("pins skills v5.0.0 (b04148e) and its lint bundle", () => {
    expect(manifest.commit).toBe(v5Commit)
    expect(Rec.keys(manifest.files)).toHaveLength(v5FileCount)
    const pinned: Readonly<Record<string, string>> = manifest.files
    const listed = Arr.map(bundle.files, (entry) => ({
      path: entry.path,
      sha256: pinned[`${bundleDirectory}/${entry.path}`],
    }))
    expect(Arr.isReadonlyArrayNonEmpty(listed)).toBe(true)
    expect(listed).toEqual(bundle.files)
    expect(pinned[`${bundleDirectory}/bundle.json`]).toBe(
      digestOf(`${skillsRoot}/${bundleDirectory}/bundle.json`),
    )
  })
})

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
    "passes the required link in a disposable checkout, so the mutants " +
      "below fail for their own fault",
    () =>
      Effect.map(
        verdictInCheckout(linkedTo(() => requiredTarget)),
        (verdict) => {
          expect(verdict).toBe("ok")
        },
      ),
  )
})
