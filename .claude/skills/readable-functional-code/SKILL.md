---
name: readable-functional-code
description: Rules for writing functional code that reads top-down and can be tested a piece at a time, in PureScript, Haskell or TypeScript (including TypeScript with Effect). Covers where over let-in, named transformations and named lambdas, branches that call named functions, maybe and either over two-arm matches, lmap and bimap over an either that rebuilds the Either, named numbers and named identity values (mempty, never a bare empty string or a sum from 0), per-declaration complexity budgets, file length and line width, module order, a denylist of abbreviations, stack-safe recursion in PureScript and Haskell, stack-safe combinators or owner-approved fixed recursion bounds in TypeScript, range bounds, how docstrings and comments are written, and TSDoc on TypeScript exports with a syntax-tree gate. Use it whenever writing, refactoring or reviewing PureScript, Haskell or TypeScript, including Effect code, when a function grows past one screen or a branch holds a formula, when briefing an agent to write functional code, and when building a lint for any of these rules. For TypeScript, its typescript.md applies the house style (budgets, file length and width, named steps, arrow functions, TSDoc, no lint-disable comments) in a project that has adopted it; For a project on effect 4, Effect API names and practice are in effect-v4. These are a house style. In a project with its own conventions, apply them only where the project has adopted them or the user asks.
license: MIT
---

# Readable functional code

Functional code invites density: a point-free chain, a lambda inside a
`map` inside a `case`, a constant nobody named. Each saves a line at the
reader's expense. These rules give up that density for code that reads
from the top down and whose every decision can be tested on its own.

The examples are PureScript, as of purs 0.15. The rules carry over to
Haskell, with the differences noted where evaluation order matters:
PureScript evaluates eagerly and Haskell lazily. For TypeScript, read
[typescript.md](typescript.md); for Effect's API, use the effect-v4
skill.

These rules are a house style. Where a project has adopted them, or the
user asks for them, they govern. In a project with other conventions,
follow its conventions and raise any rule here as a proposal; don't
restyle code the task didn't touch.

Related skills: decision-core-architecture says where pure functions go
in an application, and purescript-rows-and-newtypes covers how their
types record requirements and errors.
[exact-and-total](../exact-and-total/SKILL.md) states the shared principles these rules assume: exact
types, no partial functions, no swallowed errors and exhaustive case
analysis.

## Versions

| Tool or package | Version |
|---|---|
| effect | 4.2.1 |
| typescript | 7.0.2 |
| typescript (tsdoc gate) | 7.0.2 |

The TypeScript examples in typescript.md compile against effect and
typescript 7.0.2, and `checks/effect-v4` in this repository checks them.
The TSDoc gate in [`tsdoc/`](tsdoc/tsdoc-gate.ts) parses with
TypeScript 7.0.2 through `typescript/unstable/ast` and
`typescript/unstable/async`, the entry points 7.0 marks unstable, and
`checks/readable-functional-code-tsdoc` runs it with 7.0.2. TypeScript 7.1
renames them to `typescript/ast` and `typescript/async`.

## Lint, or review

Rules 2 and 10 and the writing conventions need a reviewer. For
TypeScript, rule 10 also has `rigor/no-unbounded-recursion`, which checks
resolved same-module callable cycles. Replace recursion with a stack-safe
combinator or obtain an owner-reviewed fixed bound. Review the audit's
limit sites. A lint can check the rest: a line count for rule 7, and for
the others a lint that parses each module and decides on its syntax
tree. Each rule states exactly what counts as a finding, so a lint and a
reviewer draw the same line.

Build such a lint on a parser. A regular
expression cannot tell code from a comment or a string, and it misses a
construct split across lines. Test the lint with a suite of small
modules, each marked to pass or to fail with a given message, because a
checker can be wrong like any other code.

A new rule lands together with the refactor that satisfies it, without
an allowlist that switches the check off. The recursion rule also admits
components with a fixed bound through an
owner-reviewed `boundedRecursions` record and the audit. Each such record
is checked against the source and the graph on every run. When a rule is
wrong for some case, raise it so the owner changes the lint. Never switch
a rule off at the line. gate-integrity covers that discipline.

## 1. `where` over `let … in`

A `where` puts the expression first and its parts after it, so the
reader sees the point before the detail.

```purescript
totalPrice order = subtotal + shipping
  where
  subtotal = sum (lineTotal <$> order.lines)
  shipping = shippingFor order.destination
```

A `let` statement inside `do` or `ado` is fine, because its bindings can
use a value bound by `←` above them, which a `where` cannot see. A
`let … in` expression is a finding everywhere else: at the top level, in
a `where`, in an instance, in a case arm, and inside a `do` block too.

## 2. Name what you pass, in `where` (review)

A lambda or inline transformation handed to `map`, `<$>`, `traverse`,
`maybe` or `either` gets a descriptive name in `where`, however short
the lambda.

```purescript
-- not this
tables = map (\rates → buildTable rates region) (validRates quotes)

-- this
tables = tableFor <$> validRates quotes
  where
  tableFor rates = buildTable rates region
```

The name says what the function makes, and the body reads as one line.
No lint checks this, and agents often miss it, so put it in every brief.

## 3. A branch calls a named function

A case arm, a guard or an `if` branch may hold:

- a name, a literal (`[]` and `{}` count), or a field of a name;
- a call, a constructor, a record, an array, a record update or an
  operator on those, with an operand that may be negated;
- at most one call on names nested inside one of those.

Anything else is logic and moves into a named function. That includes
a lambda, an `if` inside a branch, and an operator applied to a call. A
`do` block in a branch is allowed only in a test module.

```purescript
-- the arm holds a formula
priceFor tier base = case tier of
  Wholesale → base * (1.0 - wholesaleDiscount) + handlingFee
  Retail → base

-- each arm calls a name, and the formula has its own test
priceFor tier base = case tier of
  Wholesale → wholesalePrice base
  Retail → base
```

A formula or decision that a user of the software would recognize is
exported and tested on its own. Plumbing, such as one step of a fold or
the assembly of a record, stays a local function or a `where` binding.

Two PureScript details bite here; purescript-gotchas has more.

- A `where` value is computed on every call. PureScript is eager, so
  logic moved out of a branch into a `where` value runs even on the path
  that never uses it. If it is costly, make it a function of what it
  reports on. In Haskell the value is lazy and this cost does not arise.
- A `where` after guards scopes over the last guard alone (as of
  purs 0.15; Haskell's covers every guard). A value several guards share
  must be bound by an inner function instead.

## 4. Use the eliminator instead of a two-arm match

A `case` on `Just` and `Nothing`, or on `Left` and `Right`, whose arms
only hand the value to a function or return a fallback, is `maybe` or
`either`. Where the `Just` arm returns the value itself, it is
`fromMaybe`. The eliminator states the whole decision in one line: which
function each outcome goes to.

```purescript
either reportFailure saveReceipt (chargeCard request)
```

An arm hands the value on only when its body is the bound name, or a
call whose last argument is the bound name and whose function and other
arguments are plain values that do not mention it. A fallback arm
(`Nothing`, or `_` beside `Just`) qualifies only when it is a plain
value or a constructor on plain values, such as `Left reason`. An arm
that does work of its own keeps the `case`. So do matches on two values
at once, matches with three arms, a guard or a `where`, and nested
patterns such as `Just (Tuple key value)`.

**A computed fallback stays a `case`.** PureScript evaluates every
argument before the call, so `fromMaybe (missingKey key) found` computes
the fallback on every call, and crashes on every call if the fallback
crashes. Keep the `case`, or use the lazy variants `maybe'` and
`fromMaybe'`, which take the fallback as a function and call it only on
`Nothing`. Haskell's arguments are lazy, so there the plain eliminator
is safe.

**An `either` that rebuilds the `Either` is a map.** When both arms of
`either` only put the value back in its constructor, perhaps after a
function, the call is changing one side or both, and the bifunctor maps
say so:

| Written | Write instead |
|---|---|
| `either (Left <<< f) Right x` | `lmap f x` |
| `either Left (Right <<< g) x` | `map g x` |
| `either (Left <<< f) (Right <<< g) x` | `bimap f g x` |
| `either (Left <<< f) g x`, where `g` returns an `Either` | `lmap f x >>= g` |

The same holds for a two-arm `case` whose arms are `Left e -> Left (f
e)` and `Right a -> Right a` or `Right (g a)`. In PureScript, `lmap`
and `bimap` come from `Data.Bifunctor` in the `bifunctors` package; in
Haskell they are `first` and `bimap` from `Data.Bifunctor`.

Treat the rule as a default. Where a match genuinely reads better, or
both arms do real work, the shapes above already leave it alone.

## 5. Name every number except 0, 1 and 2, and every identity

A number literal belongs in a named top-level constant: a value with no
arguments, or a field of a settings record, where the field names it.
Anywhere else it is a finding, including in a pattern, an instance, a
`where` binding or a `let` in `do`; negating it does not exempt it, so
`-0.5` needs a name. 0, 1 and 2 need none, so a midpoint, a count and a
halving stay as they are.

This is the most this skill allows. A project may be stricter, and its
own rules take precedence: a project whose lint permits only 0 and 1
names its 2s too.

```purescript
secondsPerHour = 3600.0

hoursFor seconds = seconds / secondsPerHour
```

A published coefficient is named with its source, in the constant's
docstring. Unit conversions live in one module, so each is written once.
Test modules are exempt, because a test's inputs are data.

An identity value is not one of those exempt numbers: written bare, it is
a magic constant. `""`, `[]`, `0` at the start of a sum, `1` at the start
of a product, and `true` or `false` at the start of an all or an any are
each the identity of an operation, and the language names it. Write
`mempty`, and fold with `foldMap`, `fold` or `mconcat` rather than a fold
from a bare start. A piece that a flag decides is `guard flag piece` in
PureScript (`Data.Monoid`) and `bool mempty piece flag` in Haskell
(`Data.Bool`), never `if flag then piece else ""`. An optional piece is a
`Maybe` folded with `foldMap`. A 0, 1 or 2 that is a count, an index or a
bound stays bare, as above. In TypeScript with Effect, the names are in
effect-v4, "Identity values have names"; without Effect, name each identity
once, as a constant beside the operation it belongs to.

```purescript
marked :: Pitch -> String
marked pitch = guard pitch.blocked "*" <> pitch.letter

runMarks :: Array (Maybe String) -> String
runMarks = foldMap fold
```

## 6. Budgets per declaration

Each top-level declaration stays within these budgets.

| Measure | Budget |
|---|---|
| Depth of nested decisions (`case`, `if`, guards, `where`) | 3 |
| Branches | 8 |
| Lines | 30 |
| `where` bindings | 8 |

Each figure was set at the knee of a measured distribution. Count the
depth, branches, lines and bindings of every declaration across the tree, and
put the budget where the curve bends, so it catches the tail and leaves
the bulk alone. For another codebase, measure that tree before choosing.
Do not adopt these numbers unexamined.

A branch counts only when its body does something. Arms whose bodies
are bare names or literals form a lookup table, and splitting one would
make it harder to read.

Without the bindings budget, rule 3 would be easy to dodge: it pushes
logic out of branches into `where` helpers, and a long `where` can hide
a whole program inside one declaration. Past eight bindings the helpers
become top-level functions, with their own tests.

When a change pushes a declaration over budget, even a rename that
lengthens its lines, split the declaration; the budget stays where it
is. Test modules are exempt.

## 7. File length and line width

These are two separate rules with separate checks.

- File length: aim for about 100 physical lines per module, with a
  hard limit of 250. Comments and blank lines count: both are part of
  what a reader navigates. Tests and tooling count too.
- Line width: 80 columns. Count characters, because `∷`
  is one column and three bytes. A formatter's width setting is the
  width it lays code out to. It does not enforce a limit: it may leave a
  long comment, string or signature alone and still pass. Split a long
  string into pieces joined with `<>`, so its value does not change.
  Rewrap a long comment without rewording it.

## 8. Modules read top-down

A module runs in this order: types with their instances, then constants,
then exported functions, then private ones. It may move forward through
those sections as often as it likes, and never back. Do not order the
body by the export list, which is often alphabetical.

Tell a constant from a function by its signature. A point-free function
has no arguments and is still a function. A
value with no arguments is a constant even when its type is an action.

Test modules are exempt, since they read as a list of cases with each
fixture beside the test that uses it.

## 9. Names say the word they stand for

Spell out the word a name shortens. The test is whether the name would
be acceptable in a newspaper article.

Enforce this with a denylist. A minimum length fails, because the
same letter is a placeholder in one function and a terse concept in the next: `x` means
any value in `square x = x * x` and a position elsewhere. No length
threshold separates those, so deciding which short names stand for a
concept takes a reader. The list includes what a lint can catch, for
example:

`acc`, `sofar`, `lo`, `hi`, `expr`, `decl`, `env`, `dir`, `pts`

These stay allowed: type variables; `_`; a symmetric pair such as
`a` and `b` in `combine a b`; a name meaning any value at all; the
established notation of the domain or a standard (`t` for a parameter
along a segment, `x` and `y` on a screen); and acronyms such as `json`.

The lint reports what binds a name, never what mentions one. A record
pun on a library's field both reads the label and binds a name of
yours, so it is reported; `{ expr: expression }` clears it and leaves
the library's label alone. Row labels count. Test modules are not
exempt.

The report lists bindings; each rename must also reach every use, which
the compiler finds. When warnings are errors, the compiler may reject
the obvious spelling for shadowing an import, and a longer name is
needed.

## 10. Keep call-stack depth independent of input size

In TypeScript, replace recursion with a stack-safe combinator or obtain
owner approval for a fixed bound on the number of simultaneous
activations, including the initial and base-case calls. The ceiling is
64. The `rigor/no-unbounded-recursion` rule checks the supported local
callable graph and the mandatory audit lists the limits of that analysis
for review. Follow the admission procedure in effect-v4's
[lint README](../effect-v4/lint/README.md). Where the project uses the
reference config, loop statements are errors outside configured test
files. Use combinators in core code.

In PureScript, a loop whose length grows with the input (characters,
tokens, records) is a self tail call, which purs 0.15 compiles to a loop,
or `tailRecM` from `Control.Monad.Rec.Class` when it runs in a monad. Ordinary
recursion of that depth overflows the stack on large input. Accumulate
without copying: `Array.snoc`, `uncons` and `drop` copy the array on
every item, so build a `List` and reverse it once, or index into the
array.

In Haskell, tail position alone is not enough: a lazy accumulator builds
a chain of unevaluated thunks, so make it strict with `foldl'` or a bang
pattern. A test with very large input checks only the paths it drives,
so a reviewer checks the rest.

## 11. No computed bounds on a range

`Array.range` (and its operator `..`) is a finding unless both bounds
are written out at the call and each is a literal, a named constant, or
arithmetic on those. A range that is partly applied or passed unapplied
is reported too, since its bounds are not visible where it is. Test
modules are not exempt, and no module may re-export `range`.

There are two reasons. A computed bound is an index loop in disguise: it
lists positions and looks each one up, which `mapWithIndex`, a fold,
`zip items (drop 1 items)` or chunking does directly. And in PureScript
`range` counts down when the upper bound is below the lower, so for an
empty array `range 0 (length items - 1)` is `[0, -1]`, not `[]`. A later
`index` that returns `Nothing` for the bogus positions then makes the
code correct by accident.

For a genuine count of positions, write small helpers that return an
empty array where `range` would count down. Haskell's `[0 .. n - 1]` is
empty when `n` is 0, so the trap is PureScript's, but the first reason
holds in both.

## Writing docstrings and comments

- Write docstrings plainly. Use short declarative sentences and
  exact terms, and state the reason once. Drop metaphor and drama:
  flourish costs clarity, and it can hide a false claim, such as a
  comment saying a range check rejects NaN when it does not.
- Comments say why. The code already says what it does.
- **Keep necessary technical notation, and use words where words
  serve.** A formula the code implements, a standard's own symbols and a
  domain's established terms stay. Elsewhere write "the weights add up
  to one", not sigma notation. When a technical term is worth using,
  define it once in a sentence, then go on in plain language.

In TypeScript, every exported declaration and every private helper with
a rule in it has a TSDoc comment, and a syntax-tree gate checks the exports;
see "Document with TSDoc" in typescript.md.

humanized-prose-review covers longer prose.

## Reviewing code against this skill

1. Is there a `let … in` expression anywhere? (A `let` statement in
   `do` or `ado` is fine.)
2. Is any lambda or inline transformation passed without a name in
   `where`?
3. Does any branch hold logic beyond the allowed shapes? Is each
   formula a user would recognize exported and tested?
4. Is any two-arm `Maybe` or `Either` match only handing values on?
   Does any eliminator compute its fallback eagerly?
5. Is any number other than 0, 1 or 2 unnamed outside a test?
6. Is any declaration over depth 3, 8 branches, 30 lines or 8 `where`
   bindings?
7. Is any module over 250 lines, or any line over 80 columns?
8. Does any module move back through types, constants, exported and
   private functions?
9. Does any binding use a denylisted or unexplained abbreviation?
10. Can a stack-safe combinator replace TypeScript recursion? Does any
    remaining recursion lack an owner-approved fixed bound of at most 64,
    with its proof and audit? Does PureScript recursion that grows with
    input lack a compiler-optimized self-tail call or `tailRecM`? Does a
    Haskell fold need a strict accumulator? Does recursion copy the
    array per item?
11. Does any `range` have a computed bound?
12. Do the docstrings and comments say why, in plain words?
