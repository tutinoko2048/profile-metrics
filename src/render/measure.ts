import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Extra room for viewers whose fonts are wider than the browser used here:
 * height × 1.11 + 8 px, the default padding of lowlighter/metrics.
 */
export const PADDING = { relative: 1.11, absolute: 8 };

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
    const y = await view.evaluate(
      `document.fonts.ready.then(() => document.querySelector("#metrics-end").getBoundingClientRect().y)`,
    );
    if (typeof y !== "number" || !Number.isFinite(y))
      throw new Error("could not measure the image");
    return Math.max(1, Math.ceil(y * PADDING.relative + PADDING.absolute));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Sets the height of the root `<svg>` element. */
export function withHeight(svg: string, height: number): string {
  return svg.replace(/^(<svg\b[^>]*?\sheight=")\d+(")/, `$1${height}$2`);
}
