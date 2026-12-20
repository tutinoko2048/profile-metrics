/**
 * Renders SVG files to PNG for visual comparison.
 *   bun scripts/screenshot.ts input.svg [more.svg...]   → writes input.png next to each
 */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

for (const input of process.argv.slice(2)) {
  const path = resolve(input);
  const svg = await Bun.file(path).text();
  const width = Number(/<svg\b[^>]*?\swidth="(\d+)"/.exec(svg)?.[1] ?? 480);
  const height = Number(/<svg\b[^>]*?\sheight="(\d+)"/.exec(svg)?.[1] ?? 800);
  await using view = new Bun.WebView({
    width,
    height,
    backend: process.platform === "darwin" ? "webkit" : { type: "chrome", url: false },
  });
  await view.navigate(pathToFileURL(path).href);
  await view.evaluate("document.fonts.ready");
  const output = path.replace(/\.svg$/, ".png");
  await Bun.write(output, await view.screenshot());
  console.log(`${output} (${width}x${height})`);
}
