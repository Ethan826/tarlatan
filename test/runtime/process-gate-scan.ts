// The process gate's scanner (plan B11b; owner rulings on A1,
// 2026-11-19 and 2026-11-20; dogfood-10 ruling 9), shared by the gate's
// test files: git-process-gate.test.ts, which states the gate's rules
// and blind spots and scans every module in src/, spawn-gate.test.ts,
// which holds the must-fail cases of dogfood-15 and its review on reaching
// and calling a process function, and process-entry-gate.test.ts, which
// holds the table of modules that may name `process` members and the
// ambient-declaration rule. The rules on how a module reaches and calls a
// process function are in process-gate-calls.ts.
// Decided on the TypeScript syntax tree, not on text.
import ts from "typescript"
import {
  bindingFindings,
  callFindings,
  importedBy,
  importsExecFile,
  memberFindings,
  optionNameOf,
  optionsOf,
  processCallName,
  runsGit,
  spawnNameFindings,
} from "./process-gate-calls.ts"

/** Every module in src/, by path relative to this directory, as text. */
export const sources = import.meta.glob<string>("../../src/**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
})

/** The one module that may start git. */
export const gitModule = "../../src/runtime/git.ts"

/** `tl-test`'s group module (dogfood-10 ruling 9). */
export const testGroupModule = "../../src/runtime/test-group.ts"

/** `tl-test`'s holder (dogfood-10 ruling 9). */
export const testHolderModule = "../../src/runtime/test-holder.ts"

/**
 * The removal of a launch's temporary directory (dogfood-11 ruling 8): it
 * runs `/usr/bin/python3` and nothing else, with an empty environment.
 */
export const removeTreeModule = "../../src/runtime/remove-tree.ts"

/**
 * The modules besides git.ts that may start a process: the three of the
 * owner's ruling on A1 (2026-11-19), `tl-test`'s two (dogfood-10 ruling
 * 9) and the removal of a launch's temporary directory (dogfood-11 ruling
 * 8).
 */
export const clientStarters = [
  "../../src/runtime/spawn.ts",
  "../../src/runtime/processes.ts",
  "../../src/runtime/client-version.ts",
  testGroupModule,
  testHolderModule,
  removeTreeModule,
]

/**
 * The CLI's entry module (owner ruling on A1, 2026-11-19), one of the
 * modules in {@link entryMembers}.
 */
export const entryModule = "../../src/facade/main.ts"

/** `tl-test`'s entry module (dogfood-10 ruling 9). */
export const testEntryModule = "../../src/facade/tl-test.ts"

/**
 * The modules that may reference `process`, each with the members it may
 * read or call, written as a dotted property access (owner ruling on A1,
 * 2026-11-19; dogfood-10 ruling 9). Every other module may name none.
 */
export const entryMembers: Readonly<Record<string, ReadonlyArray<string>>> = {
  [entryModule]: ["argv", "env", "exit"],
  [testEntryModule]: ["argv", "env", "exit"],
  [testGroupModule]: ["kill", "pid", "on", "off"],
  [testHolderModule]: ["kill", "pid", "on", "argv", "exit"],
}

/** The `process` members the module at `path` may use; none for a path the table does not name. */
const membersAt = (path: string): ReadonlyArray<string> =>
  entryMembers[path] ?? []

const processModules = [
  "node:child_process",
  "child_process",
  "node:cluster",
  "cluster",
  "bun",
]

/**
 * The process modules each module may import, by path. git.ts keeps the
 * policy it had under B11b, every process module. The owner's ruling on
 * A1 (2026-11-19) lets the three client starters import
 * `node:child_process` and nothing else: not `bun`, `cluster`,
 * `node:cluster` or the unprefixed `child_process` (review B16). Every
 * other module, the entry module included, gets none.
 */
const importPolicy: Readonly<Record<string, ReadonlyArray<string>>> = {
  [gitModule]: processModules,
  ...Object.fromEntries(
    clientStarters.map((path) => [path, ["node:child_process"]]),
  ),
}

/** The process modules the module at `path` may import; none for a path the policy does not name. */
const permittedImports = (path: string): ReadonlyArray<string> =>
  importPolicy[path] ?? []

const processGlobals = ["Bun", "process"]

/** Whether a variable declaration list is `const` or `var`: not `let`, `using` or `await using`. */
const isConstOrVar = (list: ts.VariableDeclarationList) =>
  (list.flags & (ts.NodeFlags.Let | ts.NodeFlags.Using)) === 0

/**
 * Whether an identifier is the name of an ambient `declare const` or
 * `declare var` declaration (owner ruling, 2026-11-20), such as
 * `declare const process: Process` in src/facade/process.d.ts. Only the
 * declared name: every use of it still counts, and so does the name of a
 * `declare let`, of a declaration without `declare`, and of one that is
 * ambient only because it sits in a `declare global` block.
 */
const isAmbientDeclarationName = (node: ts.Identifier) => {
  const declaration = node.parent
  if (!ts.isVariableDeclaration(declaration) || declaration.name !== node)
    return false
  const list = declaration.parent
  const statement = list.parent
  return (
    ts.isVariableDeclarationList(list) &&
    isConstOrVar(list) &&
    ts.isVariableStatement(statement) &&
    (statement.modifiers ?? []).some(
      (modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword,
    )
  )
}

/** Whether an identifier is a reference to a global, not a property name or declaration. */
const isGlobalReference = (node: ts.Identifier) => {
  const parent = node.parent
  if (ts.isPropertyAccessExpression(parent) && parent.name === node)
    return false
  if (ts.isPropertyAssignment(parent) && parent.name === node) return false
  if (ts.isImportSpecifier(parent) || ts.isPropertySignature(parent))
    return false
  if (isAmbientDeclarationName(node)) return false
  return processGlobals.includes(node.text)
}

/**
 * Whether a global reference is `process.<member>` for one of `members`:
 * `process` as the object of a dotted property access naming one of them.
 * `process["argv"]`, `process` passed on whole and any other member are
 * not.
 */
const isPermittedMember = (
  node: ts.Identifier,
  members: ReadonlyArray<string>,
) => {
  const parent = node.parent
  return (
    node.text === "process" &&
    ts.isPropertyAccessExpression(parent) &&
    members.includes(parent.name.text)
  )
}

/** Every node of a parsed module, depth first. */
const nodesOf = (text: string): ReadonlyArray<ts.Node> => {
  const file = ts.createSourceFile(
    "module.ts",
    text,
    ts.ScriptTarget.ES2022,
    true,
  )
  const found: Array<ts.Node> = []
  const visit = (node: ts.Node): void => {
    found.push(node)
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

/**
 * The syntax errors TypeScript reports for a module, as findings. A module
 * that does not parse may hold code the syntax tree does not show, so the
 * gate fails it rather than judge a partial tree.
 */
const parseFindings = (text: string): ReadonlyArray<string> =>
  (
    ts.transpileModule(text, {
      reportDiagnostics: true,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    }).diagnostics ?? []
  ).map(
    (diagnostic) =>
      `does not parse: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`,
  )

/**
 * What a module does that the gate forbids: a syntax error, a process
 * module imported that `permitted` does not list, a process global
 * referenced (except `process.<member>` for one of `members`), a
 * permitted `node:child_process` bound in any form but a named import of
 * `spawn`, a process function reached as a property, the name `spawn` used
 * other than as a callee, any import or call of `execFile`, an `execFile`
 * or `spawn` call without an explicit `env`, with a signaling option or
 * with anything but plain properties in its options, or "git" as such a
 * call's program (unless `mayRunGit`).
 */
export const processFindings = (
  text: string,
  permitted: ReadonlyArray<string>,
  mayRunGit: boolean,
  members: ReadonlyArray<string> = [],
): ReadonlyArray<string> => [
  ...parseFindings(text),
  ...nodesOf(text).flatMap((node) => [
    ...importedBy(node)
      .filter(
        (name) => processModules.includes(name) && !permitted.includes(name),
      )
      .map((name) => `imports ${name}`),
    ...bindingFindings(node, permitted),
    ...memberFindings(node),
    ...spawnNameFindings(node),
    ...(ts.isIdentifier(node) &&
    isGlobalReference(node) &&
    !isPermittedMember(node, members)
      ? [`references ${node.text}`]
      : []),
    ...(importsExecFile(node) ? ["imports execFile"] : []),
    ...(ts.isCallExpression(node) ? callFindings(node) : []),
    ...(ts.isCallExpression(node) && !mayRunGit && runsGit(node)
      ? ["runs git outside git.ts"]
      : []),
  ]),
]

/** Whether an options property is `env` with a value other than `{}`: shorthand, a variable, or an object with any member. */
const isNonEmptyEnvironment = (property: ts.ObjectLiteralElementLike) =>
  optionNameOf(property).includes("env") &&
  !(
    ts.isPropertyAssignment(property) &&
    ts.isObjectLiteralExpression(property.initializer) &&
    property.initializer.properties.length === 0
  )

/**
 * Whether a process call's `env` is anything but an empty object literal
 * (`env: {}`), which the removal module must pass (dogfood-11 ruling 8).
 * A shorthand `env`, a variable or an object with any member counts. The
 * name is read as every options rule reads it (process-gate-calls.ts), so
 * `"env": parent` counts as surely as `env: parent` (dogfood-16, review
 * I1). Options not written as an object literal count too.
 */
const passesNonEmptyEnvironment = (node: ts.CallExpression) => {
  const options = optionsOf(node)
  if (options.length === 0) return true
  return options.some((written) =>
    written.properties.some(isNonEmptyEnvironment),
  )
}

/** The removal module's own rule: every process call passes `env: {}` (dogfood-11 ruling 8). */
const emptyEnvironmentFindings = (text: string): ReadonlyArray<string> =>
  nodesOf(text).flatMap((node) =>
    ts.isCallExpression(node) &&
    processCallName(node).length > 0 &&
    passesNonEmptyEnvironment(node)
      ? processCallName(node).map(
          (name) => `${name} with an environment other than {}`,
        )
      : [],
  )

/** What the module at `path` does that the gate forbids, under that path's own rules. */
export const findingsAt = (
  path: string,
  text: string,
): ReadonlyArray<string> => [
  ...processFindings(
    text,
    permittedImports(path),
    path === gitModule,
    membersAt(path),
  ),
  ...(path === removeTreeModule ? emptyEnvironmentFindings(text) : []),
]

/** The number of calls named `name` in a module. */
export const callsNamed = (name: string, text: string) =>
  nodesOf(text).filter(
    (node) =>
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name,
  ).length
