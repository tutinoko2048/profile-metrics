import { escape } from "./jsx-runtime.ts";

/**
 * Renders a comment body as inline markup, close to what lowlighter/metrics showed:
 * headings become bold, quotes italic, code stays code, everything else is plain text.
 * Code blocks keep their first `codelines` lines.
 */
export function inlineMarkdown(text: string, { codelines = 2 } = {}): string {
  const out: string[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = /^\s*(```|~~~)\s*([\w+-]*)/.exec(line);
    if (fence) {
      const code: string[] = [];
      for (i++; i < lines.length && !(lines[i] ?? "").trim().startsWith(fence[1] ?? "```"); i++)
        code.push(lines[i] ?? "");
      out.push(codeBlock(code, fence[2] ?? "", codelines));
      continue;
    }
    const heading = /^\s*#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      out.push(`<b>${inline(heading[1] ?? "")}</b>`);
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      out.push(`<i>${inline(quote[1] ?? "")}</i>`);
      continue;
    }
    out.push(inline(line));
  }
  return out.join("\n").trim();
}

/** Inline code spans; the rest is escaped text with emphasis markers removed. */
function inline(text: string): string {
  return text
    .split(/(`[^`]+`)/)
    .map((part) =>
      part.startsWith("`") && part.endsWith("`") && part.length > 2
        ? `<code>${escape(part.slice(1, -1))}</code>`
        : escape(part.replace(/(\*\*|__)(.+?)\1/g, "$2").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")),
    )
    .join("");
}

function codeBlock(lines: string[], language: string, codelines: number): string {
  const kept = lines.slice(0, codelines).map(escape).join("\n");
  const more = lines.length - codelines;
  const trimmed =
    more > 0
      ? `\n<span class="token trimmed">(${more} more ${more === 1 ? "line was" : "lines were"} trimmed)</span>`
      : "";
  const classes = ["language-multiline", language ? `language-${language}` : ""]
    .filter(Boolean)
    .join(" ");
  return `<code class="${classes}" xml:space="preserve">${kept}${trimmed}</code>`;
}
