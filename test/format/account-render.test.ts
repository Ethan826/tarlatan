// `tl account`'s two outputs come from one structure (dogfood-40b1 rulings
// 4 and 6; new behavior): `--json` decodes back to the very account, and
// Markdown shows every row kind and every unsupported reason with the same
// fields; both write each path reversibly, so two names that differ never
// print alike and each reads back to its text. Markdown is checked as a
// CommonMark parser reads it (review mxml0ey0-tof2hb F4): each path's
// heading is one code span holding exactly its reversible writing, and a
// rename's two paths are two code spans. A header field not known before
// the walk stopped prints as "unknown", in Markdown and in JSON (F7).
// Counterexamples: a renderer that leaves out a row kind or a reason the
// other shows; a path written lossily; `a.txt #` shown as `a.txt`, `a&amp;b`
// as `a&b`, or a rename's ` to ` taken for the separator; `finalTree` left
// out of the JSON. A changed gitlink's path in the stop's detail is a code
// span too (review mxmmlu4z-2f4wyc F5; new behavior): `sub&amp;module` and
// `sub&module` no longer print alike.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import MarkdownIt from "markdown-it"
import {
  TransitionKinds,
  type UnsupportedReason,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import {
  Account,
  AccountLink,
  unknownField,
  Unsupported,
} from "../../src/domain/account.ts"
import { reversiblyPrintable } from "../../src/domain/printable.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import {
  accountPrinted,
  incompleteAccountStatus,
} from "../../src/facade/cli-print.ts"
import { checkWords, reasonWords, rowWords } from "../../src/format/account.ts"
import { accountSession, treeOf } from "../features/account-fixtures.ts"
import {
  accountWith,
  awkwardPaths,
  everyReason,
  everyRow,
  markdownPaths,
  markdownRows,
  stopFor,
} from "./account-render-fixtures.ts"

/** The account printed as Markdown or as JSON, with its exit status. */
const printedAs = (json: boolean, account: Account) =>
  accountPrinted(
    new ShowAccount({ session: Option.some(accountSession), json }),
    Effect.succeed(account),
  )

/** The JSON printout decoded back into an account. */
const decodedJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Account))

/** The JSON a printout holds, as plain data. */
const parsed = (text: string): unknown => JSON.parse(text)

/** Markdown's reversible writing read back (domain/printable.ts). */
const unescaped = (text: string) =>
  text.replace(/\\\\|\\u\{([0-9a-f]+)\}/g, readBack)

/** One escape read back: a doubled backslash, or a code point. */
const readBack = (match: string, hex?: string) =>
  hex === undefined ? match.slice(1) : String.fromCodePoint(parseInt(hex, 16))

/** The lines of a row as Markdown shows it, by its fields. */
const rowTexts = (row: Account["rows"][number], index: number) =>
  Schema.is(AccountLink)(row)
    ? [
        `${String(index + 1)}. ${rowWords[row.kind]}`,
        `at ${String(row.position)} (op ${opOf(row)})`,
        `${row.fromTree} to ${row.toTree}`,
      ]
    : [
        `${String(index + 1)}. ${rowWords[row.kind]}`,
        `at ${String(row.position)}: ${row.fromDigest} to ${row.toDigest}`,
      ]

/** A CommonMark parser, as markdown-it's preset reads CommonMark. */
const parser = new MarkdownIt("commonmark")

/** What these tests read of a parsed token. */
interface Parsed {
  readonly type: string
  readonly content: string
  readonly children: ReadonlyArray<Parsed> | null
}

/** An inline token's children as their type and content, read back. */
const childrenOf = (token: Parsed | undefined) =>
  (token?.children ?? []).map((child) => [child.type, unescaped(child.content)])

/** Each third-level heading's inline content, as parsed. */
const headingsOf = (markdown: string) => {
  const tokens = parser.parse(markdown, {})
  return tokens.flatMap((token, index) =>
    token.type === "heading_open" && token.tag === "h3"
      ? [childrenOf(tokens[index + 1])]
      : [],
  )
}

/** Whether a parsed token is a code span. */
const isCodeSpan = (token: Parsed) => token.type === "code_inline"

/** The code spans of an inline token, read back. */
const codeSpansOf = (token: Parsed) =>
  (token.children ?? []).filter(isCodeSpan).map(contentOf)

/** A token's content, read back. */
const contentOf = (token: Parsed) => unescaped(token.content)

/** Whether `token`, after `previous`, is a line's inline content. */
const isLineContent = (token: Parsed, previous: Parsed | undefined) =>
  token.type === "inline" && previous?.type !== "heading_open"

/** Whether a line holds any code span. */
const hasSpans = (spans: ReadonlyArray<string>) => spans.length > 0

/** The code spans of each line outside a heading that holds any. */
const spansOutsideHeadings = (markdown: string) => {
  const tokens = parser.parse(markdown, {})
  return tokens
    .filter((token, index) => isLineContent(token, tokens[index - 1]))
    .map(codeSpansOf)
    .filter(hasSpans)
}

/** Each path's heading as it must parse: one code span, reading back. */
const expectedHeadings = (account: Account) =>
  account.paths.map((history) => [["code_inline", history.path]])

/** Each rename's two paths, in the order shown. */
const expectedRenames = (account: Account) =>
  account.paths.flatMap((history) =>
    history.entries
      .filter((entry) => entry.transition.kind === TransitionKinds.Renamed)
      .map((entry) => [entry.transition.fromPath, entry.transition.toPath]),
  )

/** A path history's path. */
const pathOf = (history: Account["paths"][number]) => history.path

/** A link's operation. */
const opOf = (link: AccountLink) => String(Option.getOrNull(link.opId))

/**
 * How Markdown shows the fixture's detail for `reason`: a changed
 * gitlink's detail is its path, so a code span (review mxmmlu4z-2f4wyc F5).
 */
const detailShown = (reason: UnsupportedReason) =>
  reason === UnsupportedReasons.GitlinkChanged
    ? `\`detail of ${reason}\``
    : `detail of ${reason}`

/** Whether a parsed token is the inline content holding the stop. */
const holdsStop = (token: Parsed) =>
  token.type === "inline" && token.content.includes("unsupported: ")

/** The code spans of the stop's inline content, read back. */
const stopSpansOf = (markdown: string) =>
  parser.parse(markdown, {}).filter(holdsStop).map(codeSpansOf)

/**
 * Gitlink paths that Markdown read as Markdown would merge or mangle: an
 * entity and the character it names, a backtick, a heading's `#`.
 */
const gitlinkPaths = ["sub&amp;module", "sub&module", "sub`m", "sub #"]

describe("tl account's Markdown and JSON", () => {
  it.effect("show every row kind, field for field", () =>
    Effect.gen(function* () {
      const account = accountWith(everyRow)
      const markdown = (yield* printedAs(false, account)).text
      const json = yield* printedAs(true, account)
      expect(yield* decodedJson(json.text)).toEqual(account)
      expect(parsed(json.text)).toMatchObject({ finalTree: treeOf("2") })
      expect(json.status).toBe(0)
      for (const [index, row] of account.rows.entries())
        for (const text of rowTexts(row, index))
          expect(markdown).toContain(text)
      expect(markdown).toContain("correction 2")
      expect(markdown).toContain("open; the worktree was not compared")
      expect(markdown).toContain(`Self-check: ${checkWords[account.selfCheck]}`)
    }),
  )

  it.effect("show every unsupported reason, field for field", () =>
    Effect.gen(function* () {
      for (const reason of everyReason) {
        for (const atCheck of [false, true]) {
          const stop = stopFor(reason, atCheck)
          const account = accountWith(everyRow.slice(0, 1), Option.some(stop))
          const markdown = (yield* printedAs(false, account)).text
          const json = yield* printedAs(true, account)
          expect(yield* decodedJson(json.text)).toEqual(account)
          expect(parsed(json.text)).toMatchObject({ finalTree: unknownField })
          expect(json.status).toBe(incompleteAccountStatus)
          expect(markdown).toContain(`unsupported: ${reasonWords[reason]}`)
          expect(markdown).toContain(`: ${detailShown(reason)}`)
          expect(markdown).toContain(`Final tree: ${unknownField}`)
          expect(markdown).toContain(
            atCheck ? "at the self-check's read" : "at 40 (op op-4)",
          )
        }
      }
    }),
  )

  it.effect("write each path reversibly, in both outputs", () =>
    Effect.gen(function* () {
      const account = accountWith([...everyRow, ...markdownRows])
      const markdown = (yield* printedAs(false, account)).text
      const json = yield* printedAs(true, account)
      const paths = account.paths.map(pathOf)
      for (const path of [...awkwardPaths, ...markdownPaths])
        expect(paths).toContain(path)
      expect(new Set(paths).size).toBe(paths.length)
      expect(headingsOf(markdown)).toEqual(expectedHeadings(account))
      for (const path of paths)
        expect(unescaped(reversiblyPrintable(path))).toBe(path)
      expect(spansOutsideHeadings(markdown)).toEqual(expectedRenames(account))
      expect(expectedRenames(account)).toContainEqual(["x to y", "to z"])
      expect((yield* decodedJson(json.text)).paths).toEqual(account.paths)
      expect(markdown).not.toContain("\u001b")
    }),
  )

  it.effect("write a changed gitlink's path as a code span", () =>
    Effect.gen(function* () {
      const shown: Array<string> = []
      for (const path of gitlinkPaths) {
        const stop = new Unsupported({
          reason: UnsupportedReasons.GitlinkChanged,
          where: stopFor(UnsupportedReasons.GitlinkChanged).where,
          detail: path,
        })
        const account = accountWith(everyRow.slice(0, 1), Option.some(stop))
        const markdown = (yield* printedAs(false, account)).text
        expect(stopSpansOf(markdown)).toEqual([[path]])
        shown.push(markdown)
      }
      expect(new Set(shown).size).toBe(gitlinkPaths.length)
    }),
  )
})
