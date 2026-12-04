// Link check for the website's hand-written pages (web/, served at
// tarlatan.org).
//
// `bun run docs` copies web/ into site/ after TypeDoc writes the API
// reference to site/api/. A relative link or image on a page therefore
// works only if its target is a file in web/, or lies under api/.
//
// Fact: every `href` and `src` attribute on every element of every
// web/*.html page, when it is relative (no scheme, not `//host`, not a
// bare `#fragment`), names a file present in web/ or a path under api/. A
// path ending in `/` names that directory's index.html. Attributes are read
// with an HTML parser (Bun's HTMLRewriter), so a link inside a comment or a
// script does not count. Counterexamples it must fail: a link to a missing
// file, a missing image, a link that climbs out of web/ with `..`, and a
// directory link with no index.html. It fails on an empty page list and on
// a scan that finds fewer relative links than the landing page has.
//
// Blind spots. It does not check that a `#fragment` names an id on the
// page, that an absolute URL answers, or that anything under api/ exists
// (TypeDoc writes it later). It reads only `href` and `src`: `srcset`,
// `url()` in style.css or in a style attribute, and pages in subdirectories
// of web/ are not checked. Attribute values are compared as written,
// without decoding character references such as `&amp;`.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, String } from "effect"
import { readdirSync, readFileSync, statSync } from "node:fs"

/** The website's source directory, from the repository root. */
const webRoot = `${import.meta.dirname}/../../web`

/**
 * The directory TypeDoc writes inside the built site; links under it count as
 * present.
 */
const apiDirectory = "api"

/** What a directory link resolves to. */
const indexPage = "index.html"

/** Whether `path` is a directory, following symbolic links. */
const isDirectory = (path: string): boolean =>
  statSync(path, { bigint: false }).isDirectory()

/** Every file under `relativeDir` of web/, as paths relative to web/. */
const filesUnder = (relativeDir: string): ReadonlyArray<string> =>
  Arr.flatMap(readdirSync(`${webRoot}/${relativeDir}`), (name) => {
    const path = String.isEmpty(relativeDir) ? name : `${relativeDir}/${name}`
    return isDirectory(`${webRoot}/${path}`) ? filesUnder(path) : [path]
  })

/** The top-level pages, web/*.html. */
const pageNames = (): ReadonlyArray<string> =>
  Arr.filter(
    readdirSync(webRoot),
    (name) => name.endsWith(".html") && !isDirectory(`${webRoot}/${name}`),
  )

/**
 * Every `href` and `src` value on the page's elements, in document order, read
 * by the parser.
 */
export const linksIn = (html: string): ReadonlyArray<string> => {
  const found: Array<string> = []
  new HTMLRewriter()
    .on("[href], [src]", {
      element: (element) => {
        found.push(
          ...Arr.filter(
            [element.getAttribute("href"), element.getAttribute("src")],
            (value) => value !== null,
          ),
        )
      },
    })
    .transform(html)
  return found
}

/**
 * Whether a link leaves the site: it has a scheme, names a host, or only names
 * a fragment of this page.
 */
const isExternalOrFragment = (link: string): boolean =>
  /^[a-z][a-z0-9+.-]*:/i.test(link) ||
  link.startsWith("//") ||
  link.startsWith("#") ||
  String.isEmpty(link)

/** The path part of a link, without its query or fragment. */
const pathPart = (link: string): string => link.replace(/[?#].*$/, "")

/**
 * One step of normalizing a path: `.` is dropped, `..` removes a segment, or
 * stays when there is none.
 */
const step = (
  segments: ReadonlyArray<string>,
  segment: string,
): ReadonlyArray<string> =>
  segment === "." || String.isEmpty(segment)
    ? segments
    : segment === ".." &&
        Arr.isReadonlyArrayNonEmpty(segments) &&
        Arr.lastNonEmpty(segments) !== ".."
      ? Arr.initNonEmpty(segments)
      : [...segments, segment]

/**
 * The file in web/ a relative link on a top-level page names, or none for
 * an external or fragment link. A path that climbs above web/ keeps its
 * leading `..` and so names no file in web/.
 */
export const targetOf = (link: string): Option.Option<string> => {
  if (isExternalOrFragment(link)) return Option.none()
  const path = pathPart(link)
  const named =
    path.endsWith("/") || String.isEmpty(path) ? `${path}${indexPage}` : path
  return Option.some(
    Arr.reduce(named.split("/"), Arr.empty<string>(), step).join("/"),
  )
}

/** Whether a target is a file in web/ or lies under the API reference. */
const isPresent = (target: string, present: ReadonlyArray<string>): boolean =>
  present.includes(target) || target.startsWith(`${apiDirectory}/`)

/**
 * Each relative link on the page whose target is not present, as `page: link`.
 */
export const brokenLinks = (
  page: string,
  html: string,
  present: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  Arr.filter(linksIn(html), (link) =>
    Option.match(targetOf(link), {
      onNone: () => false,
      onSome: (target) => !isPresent(target, present),
    }),
  ).map((link) => `${page}: ${link}`)

/** How many links on the page are relative, so checked. */
const relativeCount = (html: string): number =>
  Arr.filter(linksIn(html), (link) => Option.isSome(targetOf(link))).length

describe("website links", () => {
  it("reads the real pages, and never passes on an empty page list", () => {
    const pages = pageNames()
    expect(Arr.isReadonlyArrayNonEmpty(pages)).toBe(true)
    expect(pages).toContain(indexPage)
  })

  it(
    "every relative link and image in web/*.html names a file in web/ or " +
      "a path under api/",
    () => {
      const present = filesUnder("")
      const pages = pageNames()
      const scanned = Arr.reduce(
        pages,
        0,
        (total, page) =>
          total + relativeCount(readFileSync(`${webRoot}/${page}`, "utf8")),
      )
      expect(scanned).toBeGreaterThanOrEqual(3)
      expect(
        Arr.flatMap(pages, (page) =>
          brokenLinks(
            page,
            readFileSync(`${webRoot}/${page}`, "utf8"),
            present,
          ),
        ),
      ).toEqual([])
    },
  )
})

describe("the link check detects what it covers", () => {
  const present = [
    "index.html",
    "style.css",
    "art/tarlatan.png",
    "guide/index.html",
  ]
  const page = (body: string): string =>
    `<!doctype html><html><head><link rel="stylesheet" href="style.css">` +
    `</head><body>${body}</body></html>`

  it("passes present files, api/ paths, external links and fragments", () => {
    expect(
      brokenLinks(
        "index.html",
        page(
          '<img src="art/tarlatan.png" alt=""><a href="api/">a</a><a ' +
            'href="api/modules.html#x">b</a><a ' +
            'href="https://example.org/x">c</a><a href="#how">d</a><a ' +
            'href="mailto:a@example.org">e</a><a ' +
            'href="./guide/?q=1">f</a>',
        ),
        present,
      ),
    ).toEqual([])
  })

  it(
    "flags a missing page, a missing image, a climb out of web/ and a " +
      "directory with no index",
    () => {
      expect(
        brokenLinks(
          "index.html",
          page(
            '<a href="missing.html">a</a><img src="art/gone.png" ' +
              'alt=""><a href="../README.md">b</a><a ' +
              'href="art/">c</a><script src="app.js"></script>',
          ),
          present,
        ),
      ).toEqual([
        "index.html: missing.html",
        "index.html: art/gone.png",
        "index.html: ../README.md",
        "index.html: art/",
        "index.html: app.js",
      ])
    },
  )

  it(
    "reads attributes, not text: a link in a comment or a script is not " +
      "one",
    () => {
      expect(
        linksIn(
          '<!-- <a href="gone.html"> --><script>const s = "<img ' +
            'src=gone.png>"</script><p>href="gone.css"</p>',
        ),
      ).toEqual([])
    },
  )

  it("resolves dot segments", () => {
    expect(targetOf("./a/../style.css")).toEqual(Option.some("style.css"))
    expect(targetOf("../../x")).toEqual(Option.some("../../x"))
    expect(targetOf("guide/")).toEqual(Option.some("guide/index.html"))
    expect(targetOf("//cdn.example.org/x.js")).toEqual(Option.none())
  })
})
