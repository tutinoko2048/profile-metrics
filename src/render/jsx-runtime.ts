/**
 * Minimal JSX runtime that renders to an XML string.
 *
 * The output is embedded in an SVG document, so it must be well-formed XML:
 * every empty element is self-closed and text is always escaped.
 * Use `raw()` only for markup that is already safe (icons, sanitized markdown).
 */

/** Markup that has already been rendered or is trusted as-is. */
export class Markup {
  constructor(readonly html: string) {}
  toString(): string {
    return this.html;
  }
}

export type Child = Markup | string | number | boolean | null | undefined | Child[];

type Props = Record<string, unknown> & { children?: Child };
type Component<P = Props> = (props: P) => Markup;

/** Characters that are not allowed in XML 1.0 documents. */
// oxlint-disable-next-line no-control-regex
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

export function escape(text: string): string {
  return text
    .replace(INVALID_XML, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Marks a string as trusted markup that must not be escaped. */
export function raw(html: string): Markup {
  return new Markup(html);
}

function renderChildren(children: Child): string {
  if (children === null || children === undefined || children === false || children === true)
    return "";
  if (Array.isArray(children)) return children.map(renderChildren).join("");
  if (children instanceof Markup) return children.html;
  return escape(String(children));
}

function renderAttributes(props: Props): string {
  let out = "";
  for (const [name, value] of Object.entries(props)) {
    if (name === "children") continue;
    if (value === true) out += ` ${name}="${name}"`;
    else if (typeof value === "string" || typeof value === "number")
      out += ` ${name}="${escape(String(value))}"`;
  }
  return out;
}

/**
 * Elements that may be self-closed. Other empty elements get a closing tag, so the
 * output also parses the same way as HTML (where `<div/>` would not be closed).
 */
const SELF_CLOSING = new Set([
  "img",
  "br",
  "hr",
  "path",
  "rect",
  "circle",
  "line",
  "polygon",
  "ellipse",
  "use",
  "stop",
]);

export function jsx(type: string | Component, props: Props): Markup {
  if (typeof type === "function") return type(props);
  const children = renderChildren(props.children);
  const attributes = renderAttributes(props);
  if (!children && SELF_CLOSING.has(type)) return new Markup(`<${type}${attributes}/>`);
  return new Markup(`<${type}${attributes}>${children}</${type}>`);
}

export const jsxs = jsx;
export const jsxDEV = jsx;

export function Fragment(props: { children?: Child }): Markup {
  return new Markup(renderChildren(props.children));
}

export declare namespace JSX {
  type Element = Markup;
  interface ElementChildrenAttribute {
    children: unknown;
  }
  interface IntrinsicElements {
    [tag: string]: Record<string, unknown> & { children?: Child };
  }
}
