import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { Config } from "./config.ts";
import { GitHubClient, GitHubError } from "./github/client.ts";

export async function writeOutput(path: string, svg: string): Promise<void> {
  // An absolute path: Bun's recursive mkdir fails with EEXIST on "."
  await mkdir(dirname(resolve(path)), { recursive: true });
  await writeFile(path, svg);
}

/**
 * Commits the image through the contents API, so the workflow needs no checkout.
 * Returns false when the file is already up to date.
 */
export async function commitOutput(
  config: Config["commit"] & { path: string },
  svg: string,
  github = new GitHubClient({ token: config.token }),
): Promise<boolean> {
  const path = config.path
    .replace(/^\.?\//, "")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const url = `/repos/${config.repository}/contents/${path}`;
  const content = Buffer.from(svg).toString("base64");

  let sha: string | undefined;
  try {
    const { data } = await github.rest<{ sha: string; content: string }>(
      config.branch ? `${url}?ref=${encodeURIComponent(config.branch)}` : url,
    );
    sha = data.sha;
    if (data.content.replace(/\s/g, "") === content) return false;
  } catch (error) {
    if (!(error instanceof GitHubError && error.status === 404)) throw error;
  }

  await github.rest(url, {
    method: "PUT",
    body: { message: config.message, content, sha, branch: config.branch },
  });
  return true;
}
