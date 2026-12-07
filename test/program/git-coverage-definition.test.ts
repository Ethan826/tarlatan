// Every git command the Program entry points run gets the clean
// environment and the three overrides (plan B11b), and the startup
// attribute check's commands also get the recorded worktree's GIT_DIR,
// GIT_WORK_TREE and GIT_COMMON_DIR (plan B11d). The production entry
// points are `worktreeProgramWith(startGit, noAttributeAllowance)`. The
// first test drives that
// same factory over a recording process call, which passes each
// invocation on to the real one, so creation and the startup check run
// against a real repository while every invocation is kept. The second
// observes the production `worktreeProgram` itself: a smudge filter that
// `$HOME/.config/git/attributes` declares is `/usr/bin/env`, so the
// checked-out file holds the environment git ran with. It must match the
// factory over the real `startGit`, so production passes `startGit` and
// nothing else. B11c refuses `info/attributes` and a repository
// `core.attributesFile`, so the probe uses git's default attributes file
// under the injected HOME, which the clean environment leaves in force
// and the attribute check does not read.
// No git command of the startup check runs a program git could report
// its environment through, so the third test pins the production
// definition on the syntax tree: `worktreeProgram` is exactly
// `worktreeProgramWith(startGit, noAttributeAllowance)`, with `startGit`
// from `runtime/git.ts` and `noAttributeAllowance` from
// `domain/attributes.ts` (decision M09: production passes the empty
// allowance).

// No git command of the startup check runs a program git could report
// its environment through, so these tests pin the production definition on
// the syntax tree: `worktreeProgram` is exactly
// `worktreeProgramWith(startGit, noAttributeAllowance)`, with `startGit`
// from `runtime/git.ts` and `noAttributeAllowance` from
// `domain/attribute-allowance.ts`, the module that defines it (decision
// M09: production passes the empty allowance). A second test feeds the
// check a wrapped `startGit`, a hand-built program and another allowance,
// and it refuses each.
import { describe, expect, it } from "@effect/vitest"
import ts from "typescript"
import { type RawModule, rawTexts } from "../raw-modules.ts"

/** The exact production definition's initializer. */
const productionInitializer =
  "worktreeProgramWith(startGit, noAttributeAllowance)"

/** The text of `src/program/worktree.ts`. */
const programSource =
  Object.values(
    rawTexts(
      import.meta.glob<RawModule>("../../src/program/worktree.ts", {
        query: "?raw",
        eager: true,
      }),
    ),
  )[0] ?? ""

/** Whether an import declaration binds the local name `name`. */
const binds = (name: string) => (statement: ts.ImportDeclaration) => {
  const bindings = statement.importClause?.namedBindings
  return (
    bindings !== undefined &&
    ts.isNamedImports(bindings) &&
    bindings.elements.some((element) => element.name.text === name)
  )
}

/** The module specifiers of the imports in `file` that bind `name`. */
const sourcesOf = (file: ts.SourceFile, name: string) =>
  file.statements
    .filter(ts.isImportDeclaration)
    .filter(binds(name))
    .map((statement) => statement.moduleSpecifier.getText())

/**
 * An initializer as its structure, not its layout: a call is its callee and
 * each argument's text, joined as `f(a, b)` whatever the line breaks or a
 * trailing comma; anything else is its text. A formatter that rewraps the
 * call leaves this unchanged, and a wrapped argument still differs.
 */
const canonicalInitializer = (initializer: ts.Expression | undefined) => {
  if (initializer === undefined) return ""
  if (!ts.isCallExpression(initializer)) return initializer.getText()
  const callee = initializer.expression.getText()
  const args = initializer.arguments.map((argument) => argument.getText())
  return `${callee}(${args.join(", ")})`
}

/**
 * The initializer of the exported `worktreeProgram`, and where `startGit`
 * and `noAttributeAllowance` are imported from.
 */
const productionDefinition = (text: string) => {
  const file = ts.createSourceFile(
    "worktree.ts",
    text,
    ts.ScriptTarget.ES2022,
    true,
  )
  const initializers = file.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations)
    .filter((declaration) => declaration.name.getText() === "worktreeProgram")
    .map((declaration) => canonicalInitializer(declaration.initializer))
  return {
    initializers,
    startGitSources: sourcesOf(file, "startGit"),
    allowanceSources: sourcesOf(file, "noAttributeAllowance"),
  }
}

describe("Program's git commands", () => {
  it(
    "defines production as the factory over startGit and the empty " +
      "allowance, and nothing else",
    () => {
      expect(productionDefinition(programSource)).toEqual({
        initializers: [productionInitializer],
        startGitSources: ['"../runtime/git.ts"'],
        allowanceSources: ['"../domain/attribute-allowance.ts"'],
      })
    },
  )
  it(
    "the production-definition check refuses a wrapped startGit, a " +
      "hand-built program or another allowance",
    () => {
      const imports =
        `import { startGit } from "../runtime/git.ts"\nimport { ` +
        `noAttributeAllowance } from "../domain/attribute-allowance.ts"\n`
      const wrapped =
        `${imports}export const worktreeProgram = worktreeProgramWith((i) => ` +
        `startGit(i), noAttributeAllowance)`
      const handBuilt =
        `${imports}export const worktreeProgram = (home: string) => ({ ` +
        `...worktreeProgramWith(startGit, noAttributeAllowance)(home) })`
      const inline =
        `${imports}export const worktreeProgram = ` +
        `worktreeProgramWith(startGit, { rootLines: ["* filter=x"] })`
      const renamed =
        `import { startGit as other } from "../runtime/git.ts"\nimport { ` +
        `startGit } from "./elsewhere.ts"\nexport const worktreeProgram = ` +
        `worktreeProgramWith(startGit, noAttributeAllowance)`
      const allowanceElsewhere =
        `import { startGit } from "../runtime/git.ts"\nimport { ` +
        `noAttributeAllowance } from "./elsewhere.ts"\nexport const ` +
        `worktreeProgram = worktreeProgramWith(startGit, ` +
        `noAttributeAllowance)`
      expect(productionDefinition(wrapped).initializers).not.toEqual([
        productionInitializer,
      ])
      expect(productionDefinition(handBuilt).initializers).not.toEqual([
        productionInitializer,
      ])
      expect(productionDefinition(inline).initializers).not.toEqual([
        productionInitializer,
      ])
      expect(productionDefinition(renamed).startGitSources).not.toEqual([
        '"../runtime/git.ts"',
      ])
      expect(
        productionDefinition(allowanceElsewhere).allowanceSources,
      ).not.toEqual(['"../domain/attribute-allowance.ts"'])
    },
  )
})
