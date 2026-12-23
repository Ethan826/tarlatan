---
name: effect-v4
description: "How to write TypeScript with Effect v4 (the effect package, 4.x): the v3 names that no longer exist or changed meaning (Either, Context.Tag, Effect.catchAll, Schema.decode, Option.fromNullable and others), the combinator to use in place of each imperative pattern, tagged errors and no throwing in core code, lifting Option and Result into Effect, Schema decoding instead of type assertions, Match on tags, Combiner and Reducer instead of hand-written merges, named identity values (String.empty, a Reducer's combineAll) instead of a bare empty string or a sum from 0, the dual data-first and data-last convention, services as Context.Service behind Layers built once in a ManagedRuntime, tests that substitute a Layer rather than a global, and tests that enforce these rules. Use it in a project whose effect dependency is version 4: whenever you write, review or plan TypeScript there, when an Effect API name comes from memory, and when you add a service, a Layer, a runtime or a test double. Not for a project on effect 3, where its names are wrong. Checked against effect 4.2.1."
license: MIT
---

# Writing TypeScript with Effect v4

Effect v4 renamed a large part of the v3 API, and most of what a model
remembers about Effect is v3. A v3 name usually fails to compile, which
costs a cycle. A few are worse: they still exist in v4 but mean
something else. This skill lists those names first, then gives the
practice for writing Effect code: combinators instead of statements,
typed failures instead of exceptions, decoding instead of asserting,
and dependencies as services behind Layers.

Related skills cover what this one leaves out. decision-core-architecture
says where pure decisions and effects live in an application.
readable-functional-code, in its reference file `typescript.md`, has
the house readability rules for TypeScript, for a project that has
adopted them. public-api-argument-shape
covers the parameters of your own public functions. gate-integrity covers
how to make the enforcing tests in the last section trustworthy.
[exact-and-total](../exact-and-total/SKILL.md) states, for any language, the principles behind this
skill's Schema decoding, `Match` on tags and typed errors: exact types,
input decoded once at the boundary, no swallowed errors and exhaustive
case analysis. This skill keeps the Effect detail.

## Versions

| Tool or package | Version |
|---|---|
| effect | 4.2.1 |
| @effect/vitest | 4.2.1 |
| typescript | 7.0.2 |
| eslint | 10.16.0 |
| @eslint/js | 10.0.1 |
| typescript-eslint | 8.74.0 |
| eslint-plugin-functional | 10.0.1 |
| typescript (lint) | 6.0.3 |

Every API name below was checked against effect 4.1.1 by reading
the package's own source (`node_modules/effect/src`) and the
documentation it ships (`node_modules/effect/AGENTS.md` and
`node_modules/effect/ai-docs`). That reading was not repeated for 4.1.4
or 4.2.1. For 4.2.1, every code block was compiled against effect 4.2.1
with TypeScript 7.0.2 under `strict` and `exactOptionalPropertyTypes`,
given stub declarations for the domain names a fragment leaves out, and
a search of the export statements in `node_modules/effect/src` covered
the table of v3 names below. The `@effect/vitest` names were checked by
compiling a use of each against `@effect/vitest` 4.2.1. The names in the
native-method and null-check rows of "Reach for the combinator" were
checked against the export statements of 4.2.1 source.

The eslint, @eslint/js, typescript-eslint, eslint-plugin-functional and
typescript (lint) rows are the versions the reference lint config in
[`lint/`](lint/README.md) was checked with. typescript-eslint 8.74.0
declares support for TypeScript below 6.1 and refuses to run under 7.0.2,
so the lint check pins TypeScript 6.0.3, the newest release below 6.1,
while the code blocks compile with 7.0.2. The names in "Closed
vocabularies" were checked against the 4.2.1 source.

Before relying on a name here, confirm it in the version you have
installed: search `node_modules/effect/src/<Module>.ts` for
`export const <name>`. Names that are reserved words are exported under
an alias, such as `try_ as try` and `catch_ as catch` in `Effect.ts`. If
the installed package ships `AGENTS.md`, read it before writing Effect
code. It is written for the installed version, and it is more current
than this skill or your memory.

Pin `effect` and every `@effect/*` package to an exact version and
commit the lockfile. Do not install `effect@latest` or use a caret
range: minor releases add and rename APIs, and an unpinned upgrade
turns a name that compiled yesterday into an error nobody chose. Treat
an upgrade as a review, with dependency-intake.

## v3 names that are wrong in v4

Each row is a v3 name a model is likely to write, and what to use in
v4. Every name in the left column was checked in effect 3.19.15 and
every name in the right column in 4.1.1. A left-column name is either
gone from 4.1.1 or, where the row shows a different call shape, takes
different arguments there. In 4.1.4 and again in 4.2.1, a search of the
source's export statements found every right-column name exported and
every left-column name without a call shape absent; of the call-shape
rows, only `Schema.decode(schema)(input)` and `yield*` of an Option were
compiled again, as must-fail controls.

| v3 | v4 |
|---|---|
| `Either`, `Either.right`, `Either.left` | `Result`, `Result.succeed`, `Result.fail` |
| `Effect.either` | `Effect.result` |
| an `Either` yielded or piped as an Effect | `Effect.fromResult(result)` |
| `Context.Tag`, `Context.GenericTag`, `Effect.Tag`, `Effect.Service` | `Context.Service` (or `Context.Reference` when there is a default) |
| `Effect.catchAll` | `Effect.catch` |
| `Effect.catchAllCause` | `Effect.catchCause` |
| `Effect.fork`, `Effect.forkDaemon` | `Effect.forkChild`, `Effect.forkDetach` |
| `Effect.zipRight` | `Effect.andThen` |
| `Layer.scoped`, `Layer.scopedDiscard` | `Layer.effect`, `Layer.effectDiscard` (they run in the layer's scope) |
| `Option.fromNullable` | `Option.fromNullishOr` |
| `Array.isEmptyReadonlyArray`, `isNonEmptyReadonlyArray` | `Array.isReadonlyArrayEmpty`, `isReadonlyArrayNonEmpty` |
| `DateTime.unsafeNow` (the `unsafeX` naming) | `DateTime.nowUnsafe` (`xUnsafe`) |
| `Schema.decodeUnknown`, `Schema.decode(schema)(input)` returning an Effect | `Schema.decodeUnknownEffect`, `Schema.decodeEffect` |
| `Schema.parseJson` | `Schema.fromJsonString` |
| `Schema.optionalWith` | `Schema.optional` (key may be missing or `undefined`) or `Schema.optionalKey` (key may be missing) |
| `Schema.Literal("a", "b")` | `Schema.Literals(["a", "b"])`; `Schema.Literal` takes one value |
| `Schema.Union(A, B)` | `Schema.Union([A, B])`, an array |
| `Schema.transform` | `Schema.decodeTo` with a `SchemaTransformation` |
| `Semigroup`, `Monoid` from `@effect/typeclass` | `Combiner`, `Reducer` in `effect` |
| `yield* someOption` inside `Effect.gen` | `yield* Effect.fromOption(someOption)` |

Two of these names still exist in v4 and mislead. `Schema.decode`
builds a transformation from a pair of getters. It does not
run a decoder, so `Schema.decode(User)(input)` is a type error rather
than a decode. `Option` and `Result` are no longer Effects. They
have their own iterators for `Option.gen` and `Result.gen`, but
`Effect.gen` cannot yield them; lift them first (see "Lift Option and
Result").

## Names that changed from 4.1.4 to 4.2.1

Code written against effect 4.1.4 can stop compiling under 4.2.1, or
compile and do something else. The rows come from the effect changelog
for 4.1.5 through 4.2.1. Each was confirmed by reading the 4.1.4 and
4.2.1 source, and the runtime rows were also run under both versions.
The check holds every row to 4.2.1: it compiles the 4.2.1 form, requires
the 4.1.4 form to fail to compile where the row says it no longer does,
and runs the behavior rows. It does not check the 4.1.4 column, which
release each change came in, or string helpers other than the four
named.

| Name | 4.1.4 | 4.2.1 |
|---|---|---|
| `String.replace`, `startsWith`, `padStart`, `repeat` and the other string helpers 4.2.0 lists | data-last only | dual, so a direct call with the string first runs at once. To pass one as a callback, wrap it in a unary function: `(n) => String.repeat(n)` |
| `Yaml.parse` | returns the value and throws on bad input | returns a `Result` that fails with an `EncodingError`, and resolves scalars by YAML 1.2 core rules; quote a value that must stay text |
| a `Result.Success` in `JSON.stringify` or `toJSON` | the value under `value` | the value under `success` (from 4.1.5) |
| `ConfigProvider.fromEnv()` | reads the environment when called | reads it at the first lookup (from 4.1.5); snapshot with `ConfigProvider.fromEnvRecord({ ...process.env })` |
| `DateTime.make` on a zoneless string such as `"2024-1-15"` | local time | UTC (from 4.1.5) |
| `Schema.NumberFromString` encoding `-0` | `"0"` | `"-0"` (from 4.1.5) |
| `Cookies.cookies` | a record keyed by name | a `ReadonlyArray<Cookie>`; read with `Cookies.get` or `Cookies.getValue` |
| `FileSystem.glob` | a pattern string and options `root`, `exclude` and `dot` | a `PathFilter.Input` and only `root`: write an exclusion as a `!` pattern, and pass `PathFilter.select(patterns, { dot: true })` for `dot` |
| `RpcServer.layerProtocolStdio`, `RpcServer.makeProtocolStdio` | values | functions: write `RpcServer.layerProtocolStdio()` |
| `HttpClient.withRateLimiter` | no `failsWith` option | without `failsWith: "RateLimiterError"`, the inferred error type also has `HttpClientError` |
| `Pool.Stats`, `Toolkit.HandlerContext`, a custom `ChildProcessSpawner.makeHandle` | no such fields | each needs a new field: `acquiring`, `modelOutput`, `exitStatus` |
| `SystemErrorTag` | no `DirectoryNotEmpty` | adds `DirectoryNotEmpty`, so an exhaustive handler needs that case |
| `Component.SharedOwner`, `Component.Shared.Owner` (`effect/ui`) | absent; 4.2.0 added them | renamed to `Component.SharedProvider`, `Component.Shared.Provider` |

## Durations and named numbers

A duration is a `Duration`, built with `Duration.minutes`,
`Duration.seconds` or `Duration.millis`. Convert it to a number with
`Duration.toMillis` (or `toSeconds`) only where a format or a schema
needs one, such as a policy field stored in milliseconds. Never multiply
out `10 * 60 * 1000` by hand.

Every other number except 0 and 1 is a named constant whose comment
gives its unit and its source. Write `const freshnessMinutes = 10`, then
`Duration.minutes(freshnessMinutes)`. A unit conversion with no
`Duration` function, such as milliseconds to the microseconds of a
monotonic stamp, is a named constant too (`microsPerMilli`).
This rule and the reference lint config below are stricter than
readable-functional-code, which also exempts 2 and lets a project be
stricter.

```ts
import { Duration } from "effect"

/** How old a reading may be and still count as fresh, in minutes. */
const freshnessMinutes = 10

const policy = {
  freshnessMillis: Duration.toMillis(Duration.minutes(freshnessMinutes)),
}
```

Tests may use bare numbers: they are example data, read beside the
assertion they feed.

## Reach for the combinator

When you reach for a statement or a native method, find the combinator
that replaces it. The table covers native array and string methods as
well as loops, so core code writes `Array.filter(xs, f)` where it might
have written `xs.filter(f)`. The module functions are dual, so they work
in a pipe, and where a native method returns `undefined` for a missing
element, the module function returns an `Option`.

The reference config forbids loop statements outside configured test
files. Use combinators in core code to avoid both loops and recursion
whose call-stack depth grows with input. `rigor/no-unbounded-recursion`
also requires approval for detected fixed-bound recursion. See
[lint/README.md](lint/README.md) for the admission procedure.

| Instead of | Write |
|---|---|
| `for` or `for...of` | `Array.map`, `Array.filter`, `Array.reduce`, `Effect.forEach` |
| `for...in` | `Record.keys`, `Record.toEntries` |
| `while`, `do...while` or recursive traversal | `Array.unfold`, `Iterable.unfold`, `Array.reduce`, `Array.reduceRight` |
| `array[0]` | `Array.head`, which returns an `Option` |
| `array.length === 0` | `Array.isReadonlyArrayEmpty`, `Array.isReadonlyArrayNonEmpty` |
| `array.push(x)` | `Array.append`, `Array.appendAll` |
| `xs.map`, `xs.filter`, `xs.some`, `xs.every`, `xs.reduce`, `xs.flatMap`, `xs.forEach` | `Array.map`, `Array.filter`, `Array.some`, `Array.every`, `Array.reduce`, `Array.flatMap`, `Effect.forEach` |
| `xs.find`, `xs.findIndex`, `xs.at(i)` | `Array.findFirst`, `Array.findFirstIndex`, `Array.get`, which return an `Option` |
| `xs.includes`, `xs.slice`, `xs.concat`, `xs.join`, `xs.sort`, `xs.reverse` | `Array.contains`, `Array.take` and `Array.drop`, `Array.appendAll`, `Array.join`, `Array.sort` with an `Order`, `Array.reverse` |
| `str.split`, `str.trim`, `str.toLowerCase`, `str.startsWith`, `str.replace`, `str.padStart` and the other string methods | `String.split`, `String.trim`, `String.toLowerCase`, `String.startsWith`, `String.replace`, `String.padStart` |
| `new Set(xs).size` to test for duplicates | `Array.dedupe`, or `HashSet` |
| `record[key]` that may be missing | `Record.get`, which returns an `Option` |
| `x === undefined`, `x !== null`, `x == null` | `Option.fromNullishOr` where the value enters the core, then `Option.match`; `Predicate.isNullish` as a guard at the boundary |
| `str === ""` | `String.isEmpty`, `String.isNonEmpty` |
| `low <= x && x <= high` | `Number.between`, `Order.isBetween` |
| `() => value` | `constant(value)` from `effect/Function` |
| `pipe(f(input), g)` | `pipe(input, f, g)` |
| `try`/`catch` | `Effect.try`, `Effect.tryPromise`, then `Effect.catchTag` |
| `throw` | `return yield* new SomeError(...)`, or `Effect.fail` |
| `await somePromise` | `Effect.tryPromise({ try, catch })` with a typed error; `Effect.promise` only for a Promise that cannot reject |
| `new Promise(...)` | `Effect.tryPromise` with a typed error |
| `JSON.parse` | `Schema.fromJsonString` with `Schema.decodeUnknownEffect`, `Schema.decodeUnknownOption` or `Schema.decodeUnknownResult` |
| `JSON.stringify` | `Schema.fromJsonString` with `Schema.encodeEffect` |
| `x as T` | a `Schema` decode at the boundary |
| `if`/`switch`/`instanceof` on a tagged union | `Match.tag`, or `Effect.catchTag` for errors |
| a string-literal field tested in a lambda, `each.verdict === "fails"` | a tagged union, filtered with `Predicate.isTagged("Fails")` and read with `Match.tag` |
| a `??` chain or a hand-written merge | `Struct.makeCombiner`, `Option.makeReducer`, `Combiner.last` |
| `isString`-style helpers you write yourself | `Predicate.isString`, `Predicate.isObject` and the rest of `Predicate` |
| `Date.now()`, `new Date()` | `DateTime.now` or `Clock.currentTimeMillis`, which a test can control |

`async` and `await` belong only in the adapter that calls a Promise API.
The code that decides what to do with the result is an Effect pipeline.

## No throwing in core code

Core functions return `Effect`, `Result` or `Option`, and never throw.
A failure the caller can act on is a tagged error in the error channel:

```ts
import { Effect, Schema } from "effect"

export class InvalidLimit extends Schema.TaggedError<InvalidLimit>()(
  "InvalidLimit",
  { limit: Schema.Number },
) {}

export const requirePositive = Effect.fn("requirePositive")(function* (
  limit: number,
) {
  if (limit <= 0) {
    return yield* new InvalidLimit({ limit })
  }
  return limit
})
```

`Data.TaggedError("InvalidLimit")<{ readonly limit: number }>` also
works and does not need a schema. Use `Schema.TaggedError` when the
error must be encoded, such as across an RPC or into a log record. Write
`return yield*` when failing inside a generator, so the compiler knows
the code after it is unreachable.

A defect means the code is wrong. `Effect.die` and `Effect.orDie` turn
a failure into a defect, which no typed handler sees, so use them only
for what cannot happen when the code is correct. If the process must
stop on a defect, stop it once, in the entrypoint.

Before adding `Effect.ignore`, ask whether any failure it swallows
should be logged. A blanket ignore makes a corrupted file and a missing
one look the same. `Effect.ignore({ log: true })` logs the full cause
and then discards the failure.

These throw or hide a failure. A lint can ban all but one of them by
syntax, and the exception says how to gate it:

- `Schema.decodeUnknownSync`, `Schema.decodeSync` and the other `*Sync`
  decoders and encoders, and `Schema.asserts`, all of which throw. The
  `*Promise` forms (`Schema.decodePromise`, `decodeUnknownPromise`,
  `encodePromise`, `encodeUnknownPromise`) reject instead. Use the
  `Effect`, `Result` or `Option` variant.
- `Option.getOrThrow`, `Result.getOrThrow` and their `With` forms. Use
  `match` or `getOrElse`, or lift into the Effect.
- `Effect.promise` on a Promise that can reject. `Effect.promise` is
  only for a Promise that cannot reject. If it rejects anyway, the
  rejection becomes a defect and never a typed failure, so no `Effect.catch`
  or `Effect.catchTag` sees it. Anything that can reject goes through
  `Effect.tryPromise({ try, catch })`, with a `catch` that returns a
  tagged error. The one-argument form fails with `Cause.UnknownError`,
  which no domain handler names. No syntax check can tell whether a
  Promise can reject, so the lint flags every `Effect.promise`, and each
  one kept goes in the gate's allowlist with the reason it cannot
  reject. The owner adds that entry; an agent that needs one stops and
  reports.
- `JSON.parse` and `JSON.stringify`. Both throw, the second on a
  `BigInt` or a cycle. Use `Schema.fromJsonString` with a decode or
  encode.
- `instanceof` on errors, a `switch` on `_tag`, `x._tag === "..."` and
  `"_tag" in x`. `instanceof` fails across two copies of a module and
  cannot see a tag. Convert a library's thrown error into a tagged
  domain error at the boundary.
- non-null assertions (`x!`) and type assertions other than `as const`.
- loops, `.push` on an array, `.length`, `array[0]`, `throw`, `try`, and `async`
  away from a boundary. Loop statements are errors throughout ordinary
  source under the reference config. The table in "Reach for the
  combinator" gives replacements.

Test files may relax the loop, mutation, parsing and native-method
rules, since mutable fixtures, test data that needs parsing and plain array
helpers are normal there.
They keep the rest.

In `checks/effect-v4/runtime/stack-safe-idioms.ts`, four runtime claims
exercise `Array.unfold`, `Array.reduce`, `Array.reduceRight` and
`Iterable.unfold` on 100,000-element inputs with Effect 4.2.1 on Bun
1.5.0. They cover ordinary arrays and nonreentrant callbacks. Review
callback stack depth and termination separately.

## Lift Option and Result into Effect

Inside an Effect, an `Option` or a `Result` is not branched on. It is
lifted, and the absence or the failure ends the pipeline:

```ts
import { Data, Effect } from "effect"

class TaskNotFound extends Data.TaggedError("TaskNotFound")<{
  readonly taskId: string
}> {}

const taskTitle = Effect.fn("taskTitle")(function* (taskId: string) {
  const store = yield* TaskStore
  const task = yield* Effect.fromOption(store.find(taskId), () =>
    new TaskNotFound({ taskId }))
  return yield* Effect.fromResult(parseTitle(task.rawTitle))
})
```

This replaces `Option.match`, `Option.isNone` and nested pipes inside a
generator. The same lift works in a `flatMap`:

```ts
import { Effect, Record, pipe } from "effect"

const settingIn = (key: string) => (settings: Settings) =>
  Effect.fromOption(Record.get(settings, key))

const readSetting = (key: string) =>
  pipe(loadSettings, Effect.flatMap(settingIn(key)))
```

`Effect.fromOption` fails with `Cause.NoSuchElementError` when given no
second argument. Pass a function that returns a domain error when the
caller needs to tell this absence from another. To go the other way,
`Effect.result` turns an Effect's failure into a `Result` value and
`Effect.option` turns it into an `Option`.

Outside an Effect, keep using `Option` and `Result` directly, and read
one with its own `match` or `getOrElse`.

## Decode, never assert

A value from outside the program (a file, a response, a message, an
environment variable, a bundled JSON file, another process's output) is
`unknown` until a `Schema` decodes it. After that it is typed and
trusted, and nothing deeper re-checks it. If code deep in the program
feels it must re-check a value's shape, fix the boundary that handed it
over.

```ts
import { Schema } from "effect"

const Config = Schema.Struct({
  pollSeconds: Schema.Int,
  label: Schema.optional(Schema.String),
})

const ConfigFromJson = Schema.fromJsonString(Config)

const readConfig = (text: string) =>
  Schema.decodeUnknownEffect(ConfigFromJson)(text)
```

The decoders come in four shapes: `decodeUnknownEffect`,
`decodeUnknownResult`, `decodeUnknownOption` and `decodeUnknownExit`,
plus `decodeEffect` and the others for input that is already typed as
the encoded form. Pick by where the result goes; avoid the `Sync` forms.
Decode several optional inputs in one `Schema.Struct` with
`Schema.optional` fields rather than a chain of `if (x !== undefined)`.
Map the schema's issue to a tagged domain error at the boundary, so the
core never sees a parse error.

Absence is `Option.none()` and never `null` or `undefined` in domain state
and in the payloads passed between modules inside the core. A payload
that crosses a public boundary (a facade to a UI shell, a wire format,
an outside caller) uses that boundary's plain representation, usually
`undefined` or `null`. Where the two conflict, the boundary wins:
convert with `Option.getOrUndefined` or `Option.getOrNull` at the
facade, and decode back to `Option` on the way in with
`Schema.OptionFromNullOr` or `Schema.OptionFromUndefinedOr`
(decision-core-architecture, "The facade").

## Closed vocabularies

A closed vocabulary is a fixed set of values the program branches on:
clients, roles, kinds, reasons, the tags of a wire format. Define it
once, as a `Schema.Enum`, in the module that
decision-core-architecture assigns it to (its section "Define each
closed vocabulary once"). The schema is the definition: the type, the
member names, the record keys, the defaults, an order and a text form
all derive from it. No other file writes the values again.

```ts
import { Array, Option, Order, Record as Rec, Schema } from "effect"

export const Channel = Schema.Enum({ Email: "email", Sms: "sms" })
export type Channel = typeof Channel.Type

export const Priority = Schema.Enum({ Low: "low", Urgent: "urgent" })
export type Priority = typeof Priority.Type

// A larger vocabulary spreads a smaller one.
export const Route = Schema.Enum({ ...Channel.enums, Nowhere: "nowhere" })

export const ChannelPriorities = Schema.Record(Channel, Priority)
export type ChannelPriorities = typeof ChannelPriorities.Type

export const defaultPriorities: ChannelPriorities = {
  [Channel.enums.Email]: Priority.enums.Low,
  [Channel.enums.Sms]: Priority.enums.Urgent,
}

/** Orders the members of a vocabulary as its definition lists them. */
export const memberOrder = <Members extends Readonly<Record<string, string>>>(
  vocabulary: { readonly enums: Members },
): Order.Order<Members[keyof Members]> => {
  const members: ReadonlyArray<string> = Rec.values(vocabulary.enums)
  const positionOf = (value: string) =>
    Option.getOrElse(
      Array.findFirstIndex(members, (member) => member === value),
      () => Array.length(members),
    )
  return Order.mapInput(Order.Number, positionOf)
}

export const PriorityOrder = memberOrder(Priority)
export const isMoreUrgent = Order.isGreaterThan(PriorityOrder)

const levels = [1, 2, 3] as const
export const Level = Schema.Literals(levels)
```

Refer to a member as `Channel.enums.Email`, including as a computed key,
as a `Match.when` pattern and as the tag of a `Schema.TaggedStruct`, and
pass it to `Schema.Literal` the same way:
`Schema.Literal(Channel.enums.Email)`. Its type is the exact string.
`Schema.Record` with the vocabulary as its key gives a type with one
required field per member, so a default that leaves a member out does not
compile.

Derive an `Order` only where the order means something, and export the
`Order` instead of numeric ranks for callers to compare. `memberOrder`
reads the members in the order they are written, so a reordered
definition is a changed order. `Schema.toFormatter(Channel)` gives a text
form for logs and errors; it prints a string in quotes. Wording for a
user belongs to the facade.

Do not define a separate record and derive the schema from it, as in
`Schema.Literals(Record.values(Channels))`. That makes plain data the
definition and gives each vocabulary two names, and `Record.values`
returns an array whose type has lost the members' order. A tuple marked
`as const`, such as `levels`, goes to `Schema.Literals` as it is; use one
for numbers, or when no code refers to a single member.

Do not write `Schema.Literals(["email", "sms"])` or
`Schema.Literal("email")` either. Code that needs a member must then
write the bare string again, and the copies drift apart. The reference
lint config bans all three forms, and bans a vocabulary's values as
string literals outside the module that defines it (see "Enforce the
rules with tests").

## Match on tags

Read a tagged union with `Match`, which checks that every case is
handled:

```ts
import { Match } from "effect"

const describe = (event: TaskEvent) =>
  Match.value(event).pipe(
    Match.tag("Started", describeStarted),
    Match.tag("Finished", describeFinished),
    Match.exhaustive,
  )
```

For errors in the error channel, `Effect.catchTag` recovers from one tag
or an array of tags, `Effect.catchTags` takes a record of handlers, and
`Effect.tapErrorTag` runs a side effect without consuming the error.
`Effect.catch` catches every typed failure; reach for it last.

## Combine with Combiner and Reducer

When two values of one shape merge, or many fold into one, use the
algebraic instances in `effect` instead of `??` chains and reduce loops.
`Combiner` combines two values; `Reducer` adds an initial value and
`combineAll`.

```ts
import { Combiner, Number, Option, Struct } from "effect"

interface Totals {
  readonly runs: number
  readonly failures: number
  readonly lastError: Option.Option<string>
}

const TotalsReducer = Struct.makeReducer<Totals>({
  runs: Number.ReducerSum,
  failures: Number.ReducerSum,
  lastError: Option.makeReducer(Combiner.last<string>()),
})

const total = TotalsReducer.combineAll(perRunTotals)
```

`Number` here is Effect's module, imported from `effect`, and it shadows
the global `Number` in that file.

`Option.makeReducer` skips `None` and combines the `Some` values.
`Option.makeReducerFailFast` returns `None` as soon as one input is
`None`. Pick the one whose rule you mean, and say which in the name.

### Identity values have names

An identity value written bare is a magic constant, like any other
unnamed number: `""`, `[]`, `{}`, `0` at the start of a sum, `1` at the
start of a product, and `true` or `false` at the start of an all or an
any. Each is a `Reducer`'s `initialValue`, and `effect` names it:
`String.empty`, `Arr.empty()`, `Record.empty()`, and the reducers
`String.ReducerConcat`, `Number.ReducerSum`, `Number.ReducerMultiply`,
`Boolean.ReducerAnd` and `Boolean.ReducerOr`.

- A concatenation is `String.ReducerConcat.combineAll` over its pieces.
  A chain of `+` that starts from `""` hides the identity.
- An optional piece is an `Option`; drop the `None`s with `Arr.getSomes`
  and fold what is left.
- A piece a flag decides is `Boolean.match` with `String.empty` for the
  false case, never `flag ? "*" : ""`.
- A sum, product, all or any over a list is its reducer's `combineAll`,
  never a reduce from a bare start.

```ts
import { Array as Arr, Boolean, Option, String } from "effect"

interface Pitch {
  readonly blocked: boolean
  readonly letter: string
}

/** The marker when the flag is set, else nothing. */
const markedIf = (flag: boolean, marker: string): string =>
  Boolean.match(flag, { onFalse: () => String.empty, onTrue: () => marker })

const writePitch = (pitch: Pitch): string =>
  String.ReducerConcat.combineAll([markedIf(pitch.blocked, "*"), pitch.letter])

const writeMarks = (marks: ReadonlyArray<Option.Option<string>>): string =>
  String.ReducerConcat.combineAll(Arr.getSomes(marks))

const noPitches: ReadonlyArray<Pitch> = Arr.empty()
```

`Boolean` and `String` here are Effect's modules, and they shadow the
globals in that file; a file that also calls the global `String(...)`
imports the module under another name (`String as Str`).

A join with a real separator, such as `Arr.join(parts, ";")`, is not a
concatenation and stays as it is. A `0` or `1` that is a count, an index
or a bound is a number, which "Durations and named numbers" covers.

The reference lint enforces named identities outside configured test
files. It covers empty string values (including empty templates), empty
array expressions and bare identities in recognized fold seed positions.
Other identity uses require review as described
in [the lint README](lint/README.md#bare-identity-values).

## Write effectful functions with Effect.fn

A storage read, then a decode, then an action, is one `Effect.gen` with
one `yield*` per step. Do not nest `.pipe(Effect.flatMap(...))` or
`.then()` chains, and do not re-check a hand-written cancellation flag
at each level:

```ts
import { Data, Effect, Schema } from "effect"

class NoStoredDraft extends Data.TaggedError("NoStoredDraft") {}

const DraftFromJson = Schema.fromJsonString(Draft)

const restoreDraft = Effect.gen(function* () {
  const stored = yield* readStoredDraft
  const text = yield* Effect.fromOption(stored, () => new NoStoredDraft())
  const draft = yield* Schema.decodeUnknownEffect(DraftFromJson)(text)
  yield* showDraft(draft)
})
```

To cancel, interrupt the fiber that `runtime.runFork` returns with
`Fiber.interrupt`.

For a reusable function that returns an Effect, use `Effect.fn("name")`,
which adds a tracing span and a better stack trace, or
`Effect.fnUntraced` on hot paths and in library code. Do not write a
function whose only body is `return Effect.gen(...)`. Add behavior such
as recovery or log annotations as extra arguments to `Effect.fn`.
Do not add it with `.pipe` on its result. Declare the return type with
`Effect.fn.Return<A, E, R>` when the inferred one is not what you mean.

## Argument shape: dual, and no uniform currying

Effect's own combinators are built with `dual` from `effect/Function`.
Each one takes its data first when called directly,
`Option.map(option, f)`, and last when used in a pipe, `pipe(option,
Option.map(f))`. The two call styles are one convention. Your
own combinators should follow it: write the implementation data-first
and wrap it with `dual(arity, implementation)`. Pass a predicate instead
of the arity when optional arguments make the arity ambiguous.

Inside a `pipe` or `.pipe(...)`, use the data-last form. Begin a pipe
with its input: `pipe(input, parse, validate)`, not
`pipe(parse(input), validate)`.

Making every function curried and unary was considered and rejected.
Effect v4 is built on `dual`, so currying your own code uniformly makes
it stop resembling the library it is written in. TypeScript's inference
also degrades through deeply nested return types, and callbacks lose
their contextual typing. Each argument costs a closure allocation, which
matters on paths that run per request, and stack traces get worse.
Public functions that are not combinators follow
public-api-argument-shape instead.

## Services, Layers and one runtime

A dependency the program reaches outside itself for (storage, a clock,
a process runner, an HTTP client, a model API) is a `Context.Service`.
Its implementation is a `Layer`. The core asks for the service in its
requirements, `R`, and never constructs it.

```ts
import { Context, Effect, FileSystem, Layer, Option } from "effect"

export class TaskStore extends Context.Service<TaskStore, {
  readonly find: (taskId: string) => Option.Option<Task>
  readonly save: (task: Task) => Effect.Effect<void, StoreError>
}>()("supervisor/TaskStore") {
  static readonly layer = Layer.effect(
    TaskStore,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      // ...build find and save over fs...
      return TaskStore.of({ find, save })
    }),
  )
}
```

The string key names the package and the module path, so two services
never share one. Attach the live Layer as a static on the class, build it
with `Layer.effect` (it runs in the Layer's scope, so
`Effect.acquireRelease` inside it is released when the runtime shuts
down), and return the implementation with `TaskStore.of`. Use
`Context.Reference` for a service that has a sensible default, such as a
setting. Compose Layers with `Layer.provide`, which hides the
dependency, and `Layer.provideMerge`, which also exposes it. Put the
transport underneath: the services built over it require the transport,
and the code that calls those services requires only the services.

Build the application's Layers once, at the composition root, into one
`ManagedRuntime.make(AppLayer)`, and run every effect through it with
`runtime.runPromise` or `runtime.runFork`. Keep `R` in the type of
whatever helper runs effects for the rest of the program, so an effect
that needs a service the runtime does not build fails to compile at the
call site. `Effect.runPromise` takes only effects with `R = never`, so
in application code outside the entrypoint a call to it either reaches
no services or provides them ad hoc, and both are wrong. Tests are the
exception: there, providing a substitute Layer is the point. For a
process whose whole life is one program, `Layer.launch` or the
platform's `runMain` is the entrypoint instead. Dispose the runtime with
`runtime.dispose()` on shutdown so finalizers run.

In a decision-core application, these services, their Layers and the
runtime belong to the Runtime layer and the Program wiring. Domain and
Features stay pure and do not import them.

## Tests substitute a Layer, never a global

A test replaces a dependency by providing a different Layer for the
service it depends on. It does not reach past the code to replace
`globalThis.fetch` or `Date.now`. Needing to replace a global
means a dependency was never injected; fix the injection.

```ts
import { Effect, Layer, Option } from "effect"

const StoreWithOneTask = Layer.mock(TaskStore, {
  find: (taskId) => taskId === "t1" ? Option.some(sampleTask) : Option.none(),
})

const title = await Effect.runPromise(
  taskTitle("t1").pipe(Effect.provide(StoreWithOneTask)),
)
```

`Layer.mock` takes a partial implementation. A member left out that
returns an Effect fails with an unimplemented defect when called, so a
test that reaches a dependency it did not set up fails instead of
passing by accident. Wire the mock Layers into the test composition
root as well, so a unit test that reaches a real transport fails loudly.
When a test double needs state, keep it in a `Ref` behind its own
service, provided with `Layer.provideMerge` so the test can read it too.
`@effect/vitest` provides `it.effect` for Effect-returning tests and
`layer(...)` for sharing a Layer across a `describe`; pin it at the
version that matches `effect`.

`Clock` and `Random` are `Context.Reference` services with live
defaults, so a test can replace them. Read time through `Clock` or
`DateTime.now`, never `Date.now()`.

Put each test at the boundary it checks. A test of the wire contract (which
call, which payload) runs against a stub transport. A test of how a use
case combines several calls runs against stub services. A test of a
derivation is a plain test of a pure function, with no Layer at all.

## Keep IO and third-party throws at the boundary

`Effect.sync` says its thunk does synchronous work. It says nothing
about whether that work is pure. Wrapped around a call into the core, it can hide IO the core
performs. A core function that takes a plain-typed lookup, such as
`(path: string) => FileIdentity`, will read the disk while it runs if
the caller passes a function that calls `lstatSync`. The types say
pure, the tests need a real disk, and the IO happens wherever the core
happens to call the lookup. A service method typed to return a plain
value or an `Option`, like `TaskStore.find` above, has the same hole
when its implementation reads synchronously. Two shapes keep the IO
visible:

- Read the facts first, as an Effect in the composition layer, and pass
  the core the results: a record from path to identity, or the list of
  identities it will need.
- Or make the lookup return an `Effect`, so that every caller's type
  shows the read.

A function from outside the program that throws, such as a parser or a
pattern compiler, is caught once, in the boundary module that wraps
that library. `Result.try` there turns the throw into a tagged error
holding what the caller needs, and nothing further in imports the
library or reads `.message` off an `unknown`. The core sees the tagged
error, or a value the boundary already checked.

A process's exit code and output are foreign data too. Decode them in
one function per command, in the boundary layer, into a tagged result
the rest of the program matches on. Do not compare `exitCode` with
numbers wherever the command is run; one decoder means one place to
change when the tool's convention does:

```ts
import { Match, Result, Schema } from "effect"

export class RefFound extends Schema.TaggedClass<RefFound>()("RefFound", {
  id: Schema.String,
}) {}
export class RefMissing extends Schema.TaggedClass<RefMissing>()(
  "RefMissing",
  {},
) {}
export class LookupUndecodable extends Schema.TaggedError<LookupUndecodable>()(
  "LookupUndecodable",
  { exitCode: Schema.Int, stderr: Schema.String },
) {}

interface ProcessOutput {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

const exitFound = 0
const exitMissing = 1

const found = (output: ProcessOutput) =>
  Result.succeed(new RefFound({ id: output.stdout.trim() }))
const missing = () => Result.succeed(new RefMissing())
const undecodable = (output: ProcessOutput) =>
  Result.fail(new LookupUndecodable(output))

export const decodeRefLookup = (
  output: ProcessOutput,
): Result.Result<RefFound | RefMissing, LookupUndecodable> =>
  Match.value(output.exitCode).pipe(
    Match.when(exitFound, () => found(output)),
    Match.when(exitMissing, missing),
    Match.orElse(() => undecodable(output)),
  )

export class PatternInvalid extends Schema.TaggedError<PatternInvalid>()(
  "PatternInvalid",
  { pattern: Schema.String, reason: Schema.String },
) {}

export const compiledPattern = (pattern: string) =>
  Result.try({
    try: () => compileGlob(pattern),
    catch: (cause) => new PatternInvalid({ pattern, reason: String(cause) }),
  })
```

`compileGlob` stands for the library's function. In a decision-core
application these functions sit in Format, the lookups' implementations
in Runtime, and Program reads the facts before it calls Domain or
Features (decision-core-architecture, "Facts in, decisions out").

## Enforce the rules with tests

A rule written only in prose decays. Within months the forbidden pattern
is back in a file nobody reviewed with it in mind. For each rule above
that a machine can check, add a test that fails the build:

- Bans (sync decoders, `getOrThrow`, `Effect.promise`, `instanceof` on
  errors, reads of `_tag`, `JSON.parse`): an ESLint rule or a test that
  walks the TypeScript syntax tree. A text search misses
  aliased imports and matches inside comments. The `typescript` 7.0
  package exports no stable compiler API, only `unstable/*` entry points;
  the TypeScript team publishes the 6.0 API as `@typescript/typescript6`
  for tools that still need it.
- Native methods and null checks in core code: native array and string
  methods called on anything but an Effect module, and `===`, `!==`,
  `==` or `!=` against `null` or `undefined`. ESLint's core
  `no-restricted-properties` rule (checked in ESLint 10.16.0) does the
  first with `allowObjects` set to the names of the Effect modules. It matches names and not types, so
  a local variable named like a module escapes. The same rule bans the
  native `Object` functions, with one exception: effect 4.2.1 has no
  function that freezes a value, so core code may call `Object.freeze` on
  a value it has just built. `no-restricted-syntax`
  does the second.
- Mutation: an assignment to a field or an element, and a mutating array
  method such as `push` or `splice` on a value whose type is an array.
  eslint-plugin-functional's `immutable-data` rule does this from the
  receiver's type, so a pure operation that happens to share the name,
  such as a persistent stack's `push`, which returns a new stack, is
  allowed. Set `ignoreClasses: "fieldsOnly"`, so that a class may assign
  its own fields but not mutate an array. A ban on the name `.push`
  would refuse the pure operation too. The rule tests for the name
  `Array`, so a mutable tuple type escapes. A lint config copied from another project must be
  checked against the table in "Reach for the combinator" row by row. One
  that bans only `array[0]`, `.push` and `.length` lets every native
  `.filter` and `.map` through.
- Named numbers: a number other than 0 or 1 anywhere but the whole
  initializer of a `const`, including object property values.
  typescript-eslint's `no-magic-numbers` does this with `ignore: [0, 1]`,
  `detectObjects` and `enforceConst`.
- Closed vocabularies: inline literals in `Schema.Literals` and
  `Schema.Literal`, `Schema.Literals` given `Record.values(...)`, and a
  vocabulary's values written as string
  literals outside its module.
- Global doubles: fail on `vi.stubGlobal`, `vi.spyOn(globalThis,
  ...)` and assignment to a global anywhere except the one adapter's own
  test. Check for the act in all three spellings.
- `R` is checked: the helper that runs effects should accept an
  effect requiring a service the runtime builds and reject one requiring
  a service it does not. Assert both with type-level tests, and keep two
  controls beside them, a helper with `R` forced to `never` and one with
  `R` unbounded, so a check that accepts everything cannot pass.
- A mocked module that does not exist: fail on a `vi.mock` whose
  specifier resolves to nothing, which substitutes nothing and stays
  green.

[`lint/eslint.rules.js`](lint/eslint.rules.js) is a reference ESLint
config for the first four items, together with the layer imports of
decision-core-architecture. It does not cover the last three. A project
copies it and passes its own layer table, core layers, vocabularies and
import aliases to `buildConfig`; [`lint/README.md`](lint/README.md) gives
the options and the steps. `checks/effect-v4-lint` in the skills
repository lints must-fail fixtures with it at the versions in the
Versions table. The top of the file lists each rule's blind spots. The
config sets `noInlineConfig`, so an inline ESLint directive has no effect
and ESLint reports a notice in its place. It also makes `@ts-expect-error`,
`@ts-ignore` and `@ts-nocheck` lint errors whatever their description, in
`.ts` source and tests.

The config also enables `rigor/no-unbounded-recursion` at severity 2
for TypeScript files under `sourceRoot`. It detects resolved cycles
within a module in the supported grammar. Review the audit's limit
sites and establish stack depth and termination for code beyond that
grammar. Follow [lint/README.md](lint/README.md) for the required audit
and approval procedure.

For recursion, the owner reviews the proof of a fixed `maxDepth` from
1 to 64 and adds a `boundedRecursions` record to the external manifest.
The rule and audit verify the record on every check. The approval tag
cannot disable the rule. An agent that needs a record stops and reports.

Every exemption from the other gates sits in an allowlist next to the gate,
with the argument for it. The owner adds each entry; an agent that needs
one stops and reports. When the allowlist empties, keep the gate as a
flat ban. gate-integrity covers proving that each of these checks can
fail.
