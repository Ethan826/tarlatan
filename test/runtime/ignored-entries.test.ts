// The digest of an ignored protected entry (review finding R1 of
// 2026-12-08): a regular file by its bytes, a link by its text and never
// its target, a missing path as absent and a directory as another kind,
// so a change of content, of link text or of kind changes the digest.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { entryDigest } from "../../src/runtime/ignored-entries.ts"

/** Runs `body` in a fresh directory, removed afterwards. */
const inDirectory = <A, E>(body: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-ignored-`)),
    body,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

const digestsByKind = (dir: string) =>
  Effect.gen(function* () {
    writeFileSync(`${dir}/AGENTS.md`, "One.\n")
    const first = yield* entryDigest(`${dir}/AGENTS.md`)
    writeFileSync(`${dir}/AGENTS.md`, "Two.\n")
    const second = yield* entryDigest(`${dir}/AGENTS.md`)
    expect(first).toMatch(/^file [0-9a-f]{64}$/)
    expect(second).not.toEqual(first)
    symlinkSync("nowhere", `${dir}/CLAUDE.md`)
    const dangling = yield* entryDigest(`${dir}/CLAUDE.md`)
    expect(dangling).toMatch(/^link [0-9a-f]{64}$/)
    symlinkSync("AGENTS.md", `${dir}/agents-link`)
    const toFile = yield* entryDigest(`${dir}/agents-link`)
    expect(toFile).toMatch(/^link /)
    expect(toFile).not.toEqual(dangling)
    mkdirSync(`${dir}/.claude`)
    expect(yield* entryDigest(`${dir}/.claude`)).toBe("other")
    expect(yield* entryDigest(`${dir}/gone.md`)).toBe("absent")
  })

describe("entryDigest", () => {
  it.effect("digests a file by bytes, a link by text, others by kind", () =>
    inDirectory(digestsByKind),
  )
})
