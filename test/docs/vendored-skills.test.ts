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
import { Array as Arr, Order, Record as Rec, String } from "effect"
import { createHash } from "node:crypto"
import { readdirSync, readFileSync, statSync } from "node:fs"
import manifest from "../../.claude/skills/VENDORED.json"

/** The vendored skills directory, from the repository root. */
const skillsRoot = `${import.meta.dirname}/../../.claude/skills`

/** The manifest's file name inside the skills directory. */
const manifestName = "VENDORED.json"

/** The SHA-256 of a file's bytes, in hex. */
const digestOf = (path: string): string => createHash("sha256").update(readFileSync(path, "utf8")).digest("hex")

/** Whether `path` is a directory, following symbolic links. */
const isDirectory = (path: string): boolean => statSync(path, { bigint: false }).isDirectory()

/** Every file under `relativeDir` of the skills directory, as paths relative to the skills directory. */
const filesUnder = (relativeDir: string): ReadonlyArray<string> =>
  Arr.flatMap(readdirSync(`${skillsRoot}/${relativeDir}`), (name) => {
    const path = String.isEmpty(relativeDir) ? name : `${relativeDir}/${name}`
    return isDirectory(`${skillsRoot}/${path}`) ? filesUnder(path) : [path]
  })

/** Every file under the skills directory but the manifest. */
const presentFiles = (): ReadonlyArray<string> => Arr.filter(filesUnder(""), (path) => path !== manifestName)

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
    const actual = Rec.map(manifest.files, (_digest, path) => digestOf(`${skillsRoot}/${path}`))
    expect(actual).toEqual(manifest.files)
  })
})
