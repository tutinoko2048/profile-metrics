import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Extra room for viewers whose fonts are wider than the browser used here:
 * height × 1.11 + 8 px, the default padding of lowlighter/metrics.
 */
export const PADDING = { relative: 1.11, absolute: 8 };

/**
 * Waits up to 10 s for the document to load and `#metrics-end` to exist, then returns
 * where it is drawn. Otherwise returns why not: the XML parse error, or the page state.
 */
const MEASURE = `(async () => {
  for (let waited = 0; waited < 10000; waited += 50) {
    const error = document.querySelector("parsererror");
    if (error) return "invalid SVG: " + error.textContent.replace(/\\s+/g, " ").trim();
    const end = document.querySelector("#metrics-end");
    if (end && document.readyState === "complete") {
      await document.fonts.ready;
      return end.getBoundingClientRect().y;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return "#metrics-end not found (" + location.href + ", " + document.readyState + ")";
})()`;

/** Measures where `#metrics-end` is drawn and returns the padded height of the image. */
export async function measureHeight(svg: string): Promise<number> {
  const directory = await mkdtemp(join(tmpdir(), "profile-metrics-"));
  try {
    // A file keeps the document out of the URL, which Chrome limits in size
    const file = join(directory, "metrics.svg");
    await writeFile(file, svg);
    await using view = new Bun.WebView({
      width: 980,
      height: 980,
      backend: process.platform === "darwin" ? "webkit" : { type: "chrome", url: false },
    });
    await view.navigate(pathToFileURL(file).href);
    const result = await view.evaluate(MEASURE);
    if (typeof result !== "number" || !Number.isFinite(result)) {
      // The start of the file is the svg element, which holds no profile data
      const written = await Bun.file(file).text();
      throw new Error(
        `could not measure the image: ${String(result)} (wrote ${written.length} characters to ${file}, starting ${JSON.stringify(written.slice(0, 60))})`,
      );
    }
    return Math.max(1, Math.ceil(result * PADDING.relative + PADDING.absolute));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Sets the height of the root `<svg>` element. */
export function withHeight(svg: string, height: number): string {
  return svg.replace(/^(<svg\b[^>]*?\sheight=")\d+(")/, `$1${height}$2`);
}
