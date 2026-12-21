import { expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { symlinkSync, writeFileSync } from "node:fs"
import {
  type PathResolution,
  realPathOfFileOrDirectory,
  resolvedPathWith,
} from "../../src/runtime/launch-path-resolution.ts"
import {
  resolvedTaskPath,
  resolvedTaskPathWith,
} from "../../src/runtime/task-path-resolution.ts"
import { inTemporary } from "./store-directory-fixtures.ts"

const directory = { directory: true, link: false, file: false }
const file = { directory: false, link: false, file: true }
const link = { directory: false, link: true, file: false }

it("walks 200,000 dot components without losing the named entries", () => {
  const paths: Array<string> = []
  const resolution: PathResolution = {
    kindOf: (path) => {
      paths.push(path)
      return Option.some(path === "/repo" ? directory : file)
    },
    linkText: () => Option.none(),
  }
  const path = `/repo/${"./".repeat(200_000)}task.md`
  expect(resolvedPathWith(resolution)(path)).toEqual(
    Option.some("/repo/task.md"),
  )
  expect(resolvedTaskPathWith(resolution)(path)).toBe("/repo/task.md")
  expect(paths).toEqual(["/repo", "/repo/task.md", "/repo", "/repo/task.md"])
})

it.each([32, 33])("enforces the link limit on a chain of %i", (count) => {
  const followed: Array<string> = []
  const resolution: PathResolution = {
    kindOf: (path) => Option.some(path === "/target" ? file : link),
    linkText: (path) => {
      followed.push(path)
      const index = Number(path.slice(1))
      return Option.some(index === count ? "/target" : `/${String(index + 1)}`)
    },
  }
  expect(resolvedPathWith(resolution)("/1")).toEqual(
    count === 32 ? Option.some("/target") : Option.none(),
  )
  expect(resolvedTaskPathWith(resolution)("/1")).toBe(
    count === 32 ? "/target" : "/1",
  )
  const allowed = Array.from(
    { length: 32 },
    (_, index) => `/${String(index + 1)}`,
  )
  expect(followed).toEqual([...allowed, ...allowed])
})

const plantChain = (root: string) => {
  writeFileSync(`${root}/target`, "task")
  Array.from({ length: 33 }, (_, index) => {
    const number = index + 1
    symlinkSync(
      number === 33 ? "target" : String(number + 1),
      `${root}/${String(number)}`,
    )
  })
}

it.effect("enforces the same boundary through the production walks", () =>
  inTemporary((root) =>
    Effect.sync(() => {
      plantChain(root)
      expect(realPathOfFileOrDirectory(`${root}/2`)).toEqual(
        Option.some(`${root}/target`),
      )
      expect(realPathOfFileOrDirectory(`${root}/1`)).toEqual(Option.none())
      expect(resolvedTaskPath(`${root}/2`)).toBe(`${root}/target`)
      expect(resolvedTaskPath(`${root}/1`)).toBe(`${root}/1`)
    }),
  ),
)
