// The project has no Bun type package; this declares the part of Bun
// 1.3.6's global HTMLRewriter (an HTML parser, lol-html) that
// test/docs/site-links.test.ts uses to read the attributes of the site's
// pages. The tests run under Bun (`bun --bun vitest`), which provides it.

/** One element the rewriter matched, as an element handler receives it. */
interface HTMLRewriterElement {
  /** The element's name in lower case, such as "a" or "img". */
  readonly tagName: string
  /**
   * The attribute's value as written in the source, or null when it is absent.
   */
  getAttribute(name: string): string | null
}

/** The handlers for one selector; only the element handler is used. */
interface HTMLRewriterHandlers {
  /** Called once for every element the selector matches, in document order. */
  element(element: HTMLRewriterElement): void
}

/**
 * Bun's streaming HTML rewriter. `on` registers handlers for a CSS
 * selector; `transform` parses the text, calls the handlers and returns
 * the rewritten text. Comments, and the contents of script and style
 * elements, are not elements, so no handler sees them.
 */
declare class HTMLRewriter {
  constructor()
  /** Registers `handlers` for the elements that match `selector`. */
  on(selector: string, handlers: HTMLRewriterHandlers): HTMLRewriter
  /** Parses `html`, calling the registered handlers, and returns the output. */
  transform(html: string): string
}
