# Reference lint config

`eslint.rules.js` is an ESLint flat config for TypeScript with Effect v4 in
a decision-core application. It bans the patterns the effect-v4 skill
replaces (loops, `throw`, `try`, casts, `!`, `let`, mutation, judged by
the receiver's type, throwing Schema
calls, `Effect.run*` outside Program, `JSON`, `Promise` and `async`), the
native array, string and `Object` methods (except `Object.freeze`, which
no Effect module replaces) and the null checks in core
layers, imports that cross a layer edge, inline literals in `Schema.Literals`
and `Schema.Literal`, `Schema.Literals` over `Record.values`, and the
names of each closed vocabulary outside the
module that defines it.

Loop statements are errors outside configured test files. Replace
recursive traversals with stack-safe combinators such as `Array.unfold`,
`Array.reduce`, `Array.reduceRight` and `Iterable.unfold`. The fixed-bound
admission procedure below applies to `rigor/no-unbounded-recursion`.

## Bare identity values

Three severity-2 `no-restricted-syntax` rules enforce named identities
in every linted `.ts` file outside `testFiles`, including tools,
non-core layers and closed vocabulary modules.

- Empty strings in value positions, including an empty template literal
  with no expressions and empty raw text. A string literal type such as
  `type Token = ""` is allowed. Templates such as
  `` `info,${key},${value}` `` stay allowed because their text and
  interpolation express the string's structure directly.
  Empty-string keys in interfaces and type literals stay clean because
  they are type positions, and empty-string keys in object literals and
  classes are written as `[String.empty]` because they are value positions.
- Empty array expressions, including an initializer or a return value.
- Bare `0`, `1`, `true`, `false`, `""`, an empty template, `[]` or
  `{}` as fold seeds. The selectors recognize `xs.reduce(f, seed)`,
  `xs.reduceRight(f, seed)`, and the data-first and data-last forms of
  `Array.reduce`, `Array.reduceRight` and `Iterable.reduce`, including
  configured module aliases.

Each matched identity gets one message. The context determines the
replacement.

| Context | Message |
|---|---|
| General empty string, including fallback functions, removal, table values and results | Use String.empty. |
| Conditional branch | Use Boolean.match with String.empty. |
| Join with an empty separator | Use String.ReducerConcat.combineAll. |
| Nullish fallback | Use an Option, or String.empty. |
| Equality or inequality with an empty string | Use String.isEmpty or String.isNonEmpty. |
| Empty array | Use Arr.empty() (the Array module or its configured alias). |
| Fold seed | Use the reducer's combineAll (such as Number.ReducerSum or Number.ReducerMax), or a named seed fixed by the domain. |

Counts, indexes and bounds such as `outs: 0`, `count === 0` and
`Schema.isGreaterThan(0)` stay allowed. The named-number rule still
applies to other numbers. An empty class body, empty struct fields
and joins with a real separator stay allowed by these selectors.

Review a counter started with `let total = 0` or `offset = 0`, since
syntax cannot distinguish its identity from an index. Empty objects
outside recognized fold seeds, numeric or Boolean identities outside
recognized fold seeds, and identities hidden behind badly named
constants also require review. The fold and join recognition is
name-based. Computed member names, destructured functions and unlisted
module aliases can escape the contextual message.

Keep `testFiles` globs restricted to test code. Production tooling
listed there escapes all three identity rules and the string concatenation
rule.

## String concatenation

`rigor/no-string-concatenation` reports an error on `+` and `+=` in every
linted `.ts` file outside `testFiles` when either operand is string-like.
The TypeScript checker recognizes strings, string literal types, template
literal types, string mapping types and string enum members. The rule
also checks members of unions and intersections and constraints of type
parameters recursively.

The message is "Join strings with String.ReducerConcat.combineAll([...]),
or a template literal with text and string expressions."
Use `String.ReducerConcat.combineAll([a, b])` or a template such as
`` `item:${a},${b}` `` when both values are strings. Convert numbers
explicitly, as in `` `count:${n.toString()}` `` or
`String.ReducerConcat.combineAll([a, n.toString()])`.
`@typescript-eslint/restrict-template-expressions` rejects a bare number
in a template.

`@typescript-eslint/restrict-plus-operands` already reports mixed
string and number operands and operands typed as `any` or `unknown`.
Both rules can report the same expression, and the concatenation rule
continues to report it if a consumer disables restrict-plus-operands.
When neither operand has a string-like type visible to the checker,
the concatenation rule has no evidence of a string join. Two `any`
operands, `any` with a number, two numbers, and unconstrained type
parameters paired with other non-string-like types escape this rule.

In a `.ts` file, no comment can switch a check off. The config sets
`linterOptions.noInlineConfig`, so an inline ESLint directive
(`/* eslint-disable */`, `eslint-disable-line`, `eslint-disable-next-line`,
`/* eslint rule: off */`) has no effect, and ESLint reports a notice on its
line instead. It also sets `@typescript-eslint/ban-ts-comment` so that
`@ts-expect-error`, `@ts-ignore` and `@ts-nocheck` are lint errors whatever
their description. Both rules cover `.ts` files only, in source and tests.
If you pass a `testFiles` glob or a vocabulary `module` that matches
another extension (such as `test/**/*.js`), that object's rules apply there
without either comment rule, so an inline directive in such a file can
still silence a ban such as the one on `throw`. ESLint reports the notice
as a warning, so run it with `--max-warnings 0` for the notice to fail the
run. The house style forbids inline suppression in every file, including
extensions these settings do not cover.

It was checked with eslint 10.16.0, @eslint/js 10.0.1, typescript-eslint
8.74.0, eslint-plugin-functional 10.0.1, TypeScript 6.0.3 and effect 4.2.1;
`checks/effect-v4-lint` in the skills repository lints must-fail fixtures
with it. Pin the same versions, or rerun that check after moving them.
typescript-eslint 8.74.0 declares support for TypeScript below 6.1 and
throws "typescript-eslint does not support TS 7.0." under 7.0.2, so keep
the lint install on TypeScript 6.0.3 even where the project compiles with 7.

Coming from eslint 9: `js.configs.recommended` in @eslint/js 10 also
turns on `no-unassigned-vars`, `no-useless-assignment` and
`preserve-caught-error`, and `/* eslint-env */` comments are now reported
as errors. ESLint 10 also finds `eslint.config.js` by searching upward from
each linted file rather than from the working directory.

## Copying it into a project

1. Copy `bundle.json` and every runtime file it lists, byte for byte, into a
   dedicated directory such as `lint-bundle/`. Record the skills repository
   commit, the manifest SHA-256 and each runtime file's SHA-256 in an
   owner-trusted lock outside that directory. Verify the complete inventory
   and hashes against the lock before importing any of the bundle, including
   its verifier. The manifest excludes its own digest.
2. Install the five packages above at exact versions, plus `effect`.
3. Write `eslint.config.js`:

```js
import { fileURLToPath } from "node:url"
import { buildConfig } from "./lint-bundle/eslint.rules.js"

export default buildConfig({
  tsconfigRootDir: fileURLToPath(new URL(".", import.meta.url)),
  layers: {
    domain: [],
    features: ["domain"],
    format: ["domain"],
    runtime: ["domain"],
    program: ["domain", "features", "format", "runtime"],
    facade: ["domain", "features", "format", "program"],
  },
  coreLayers: ["domain", "features", "format"],
  vocabularies: [
    { constant: "Client", module: "src/domain/clients.ts", names: ["claude", "codex"] },
    { constant: "Role", module: "src/domain/roles.ts", names: ["implementer", "reviewer", "corrector"] },
  ],
  aliases: { Array: ["Arr"], Schema: ["S"] },
  ignores: ["lint-fixtures/**"],
})
```

   The example is one project's settings; replace each value with yours.
4. Port `checks/effect-v4-lint/fixtures` into the project with its own
   names, and run them in its tests, so the project's copy is seen to fail
   (gate-integrity). Remove the project's inline ESLint directives and its
   `@ts-expect-error`, `@ts-ignore` and `@ts-nocheck` comments, and fix
   what they hid.
5. Have the owner review any remaining recursion and select the external
   approval manifest. Run the mandatory uncached recursion audit and the
   ordinary lint command below on every project check.

## Options

| Option | Required | Meaning |
|---|---|---|
| `tsconfigRootDir` | yes | Directory of the tsconfig for type-aware rules. |
| `layers` | yes | Layer directories under `sourceRoot`, each mapped to the layers it may import. A layer missing from another's list may not be imported by it. decision-core-architecture's onion generator (`diagram/onion.ts`) returns the same shape from `layerTable(spec)`, so a project's drift test can compare the drawing with this option. |
| `coreLayers` | yes | Layers that also ban native methods, null checks, native `Set` and `Map`, and platform imports. |
| `vocabularies` | no | `{ constant, module, names }` for each closed vocabulary. The names may appear as string literals only in `module`. Add a vocabulary's names when you add the vocabulary. |
| `aliases` | no | Names Effect modules are imported under, such as `{ Array: ["Arr"], Schema: ["S"] }`. They are exempt from the native-method ban and count as their module names in the contextual syntax bans, including identity folds and joins. |
| `sourceRoot` | no | Directory holding the layer directories; default `src`. Use a nonempty project-relative POSIX path without empty segments, `.`, `..`, glob syntax or backslashes. |
| `testFiles` | no | Test code only; default `test/**/*.ts`. Tests are exempt from the identity and string concatenation rules. They keep the failure, asynchrony, Effect and vocabulary bans. The recursion rule still applies to `.ts` files under `sourceRoot`. Both comment rules apply to `.ts` tests too: an inline directive has no effect there, and `@ts-expect-error`, `@ts-ignore` and `@ts-nocheck` are errors. A glob that matches another extension (such as `test/**/*.js`) gets the test rules without either comment rule. |
| `platformImports` | no | Import patterns banned in core layers; default `node:*`, `bun`, `bun:*`. |
| `project` | no | tsconfig paths; default `./tsconfig.json`. |
| `ignores` | no | Extra ignore globs. |
| `boundedRecursions` | no | Mirror of the owner-reviewed external approval manifest's array. Defaults to an empty array. Each record identifies one cyclic component and its fixed maximum depth. |

`buildConfig` throws on a layer table that names an unknown layer and on a
vocabulary with no names.

## Local callable cycles

`rigor/no-unbounded-recursion` is a severity-2 rule on every regular
`.ts` file under `sourceRoot`, including declaration files and files
matched by a test glob. It uses the TypeScript compiler program from
the typed ESLint parser. It records executable callable identities,
direct and constructor calls, and potential callback invocations
within the same module. Tail position also forms an invocation edge.
Each cyclic strongly connected component requires an exact reviewed
approval. An unapproved component yields an error at its first member
with the full internal and incoming edge inventories and a shortest cycle
witness. Missing type information or an unresolved supported target
fails analysis.

Every member of an approved component has one attached TSDoc tag on
its own line. A countdown has this form.

```ts
/**
 * @recursionBound 4 finite digit domain
 */
export const countdown = (n: Digit): number => {
  return n === 0 ? 0 : 1 + countdown(n === three ? two : n === two ? 1 : 0)
}
```

Use exactly one ASCII space between the tag token, decimal depth and
reason. Depth is an integer from 1 through 64 without a sign or leading
zero. The reason is nonempty, single-line text without surrounding
whitespace. All member tags must agree exactly. The tag block must be
the last leading comment before a function declaration implementation,
class method or constructor implementation, class property initialized
with an arrow or function expression, or single-declarator `const`
variable statement initialized with an arrow or function expression.
Overload signatures, object members, inline callbacks and IIFEs
cannot hold an approval tag. Move such recursion to an approvable
declaration. Tag-like text in strings and ordinary comments grants
no approval.

The external JSON manifest has schema version 1 and an array
`boundedRecursions`. Each record contains the following fields.

| Field | Required identity or proof |
|---|---|
| `ruleId` | `rigor/no-unbounded-recursion` |
| `file`, `sha256` | Project-relative POSIX source path and lowercase SHA-256 of its exact UTF-8 bytes. |
| `members` | Sorted, unique nonempty array of half-open UTF-16 callable spans `{start, end}`. |
| `recursiveEdges`, `entryEdges` | Exact sorted internal and incoming edge arrays from the audit's component. Each edge includes `from`, `to`, `site`, `origin` and `kind`. The module evaluation context is `"module"`. Incoming edges may be empty. |
| `maxDepth`, `reason` | The fixed ceiling and exact reason in every member tag. The depth includes initial and base-case activations. |
| `invariant` | Universal declared entry domain and closed representation invariants. |
| `decrease` | Finite measure, strict decrease and worst-case activation bound. |
| `evidence` | Identifier of the owner's review or proof record. |
| `invariantFiles` | Sorted unique array of other project-relative regular files and their SHA-256 digests, as `{file, sha256}`. Include every proof dependency. |

Order records by file and first member span. Order members by start
then end, and edges by site, origin, kind, target and source context.
The decoder rejects unknown fields, invalid paths, malformed hashes,
duplicate or unsorted records and inventories, and invalid proof text.
`buildConfig` throws on a malformed mirror. The audit also checks for
duplicate JSON keys in the external manifest.

The proof must cover every valid value of every declared entry type,
including other modules' calls, and all receiver, captured and module
state and potential re-entry. An assumption about current callers
cannot bound a declared wider domain. Pin closed constructor invariants
and the files that enforce them. A conservative ceiling is acceptable
if the proof establishes it and it is at most 64. The owner reviews
the invariant, decrease and worst case. The checker verifies the
record's identity and structure. The proof must also establish
termination. A fixed activation bound alone is insufficient.

The synthetic countdown record in the check suite illustrates the
full format with concrete spans and digests. Fixture evidence is
synthetic. [Manifest](../../../checks/effect-v4-lint/projects/approved-countdown/approvals.json)

For a consumer, pass the reviewed array to the config. This example
reads the external manifest selected by the owner's command.

```js
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { buildConfig } from "./lint-bundle/eslint.rules.js"

const approvals = JSON.parse(
  readFileSync(new URL("../approved.json", import.meta.url), "utf8")
)

export default buildConfig({
  tsconfigRootDir: fileURLToPath(new URL(".", import.meta.url)),
  layers: { domain: [], features: ["domain"] },
  coreLayers: ["domain"],
  boundedRecursions: approvals.boundedRecursions,
})
```

The local rule checks the source digest, tags and exact member and
edge inventories against this mirror. Faults have named severity-2
categories, including `malformed-tag`, `misplaced-tag`,
`duplicate-tag`, `acyclic-tag`, `missing-tag`,
`member-tag-mismatch`, `missing-record`, `stale-record` and
`unmatched-record`. Every member and edge span must end within the
source's UTF-16 length. The rule and audit report
`record-span-out-of-range` at line 1, column 1 for a span past that
length. The audit exits 1 for this source-dependent fault.
An unapproved component still reports
`unapproved-scc`. Records for the same file sharing any member span
fail decoding with `duplicate-record`. Disjoint incomplete member
sets fail local reconciliation as stale or unmatched records.

Run the project audit from the project root after verifying the bundle.
The owner selects a manifest outside the project's canonical realpath.
A project without approvals still supplies
`{"schemaVersion":1,"boundedRecursions":[]}` explicitly.

```sh
bun lint-bundle/recursion.audit.js --root . --source-root src \
  --approvals ../approved.json --min-files 25 \
  --expect-file src/domain/known.ts
bun node_modules/eslint/bin/eslint.js --max-warnings 0 "src/**/*.ts" "test/**/*.ts"
```

Use the project's reviewed scan floor and named members. Repeat
`--expect-file` for each named member. The audit enumerates the physical
source tree independently, rejects symbolic links and nonregular entries,
reads strict UTF-8 without a byte-order mark, and inventories other
extensions. It uses ESLint's ordinary file-relative configuration lookup
for each exact scoped file, checks the effective rule, options and typed
parser, and compares independently analyzed diagnostics with actual
uncached lint results. It checks each effective mirror against the
external manifest, independently verifies exact record and physical
source and invariant file digests, and reconciles every record with
the scoped graph. It rejects ignored, deleted, unreadable or excluded
record files with `record-not-analyzed`. Every record must match an
observed component.

The audit gives the same report in CI and locally, except for the text
of fatal `Parsing error:` messages with a null rule ID. typescript-eslint
can word these messages differently when a tsconfig excludes a file.
Every other report field remains identical.

The private analysis parse passes `disallowAutomaticSingleRunInference: true`
to typescript-eslint and sets `TSESTREE_SINGLE_RUN=false` for the duration
of each synchronous parser call. An explicit environment override takes
precedence over the parser option. A single-run program created by the
private parse can otherwise be reused by ESLint's subsequent lint and cause
incorrect typed-rule results or a lint failure. The audit restores the
original environment value in `finally`, deleting the variable if it was
absent. ESLint uses the consumer's effective parser options and environment
for its own lint, and the audit records the consumer's options in the
configuration identity.

The audit is mandatory and uncached on every routine project check.
Invalid command or manifest input exits 2 first. Effective configuration
failure exits 2 next, with a finding for every record file that was
not analyzed. Reconciliation and other scoped obligation failures exit
1. Exit 0 means the scoped audit passed. The ordinary lint command
also enforces the other rules and zero warnings.

The external manifest selected by the owner's command establishes
authority. Until an independent trusted runner supplies host isolation,
the audit demonstrates agreement with that manifest. A process with
write access can edit the manifest. The report states this boundary.

The audit report includes the file census, per-file nodes, edges,
components, diagnostics, configuration and bundle identity, approved
components and approval count (including zero), and limit sites.
Each approved component lists its file, members, maximum depth, evidence
identifier and member, recursive-edge and incoming-edge counts.
The coordinator records the candidate tree and command, pinned
versions, exact report, dispositions of the limits and unscanned source
kinds, and unresolved review obligations.
The effective configuration identity uses project-relative parser paths
and rule root after checking their actual canonical values. Raw tool
failure messages are kept in classified tool details.

The detector's claim is confined to the supported local graph. Limit
sites include external calls, parameters and stored or returned
callables, mutable or computed targets, implicit constructors, accessors,
open virtual dispatch, structural implementations, reflection and
tagged templates. Explicit local inheritance relationships contribute
possible override targets. Further runtime dispatch is a review
boundary. A complete graph can contain reviewed limits. A missing
member on a receiver with a resolved library type is an external-flow
limit. Implicit constructor invocation limits include the inspected
local call and callback targets, sites and origins. A missing
program, unreadable source or unresolved supported target makes the
analysis incomplete and fails the gate. A successful audit establishes
that every supported cyclic component agrees with an exact reviewed
record. Runtime bounds and unsupported dispatch require review evidence.

## What it misses

Every rule group states its blind spots at the top of `eslint.rules.js`. Read
them before relying on a clean lint run.
