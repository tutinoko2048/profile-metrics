#!/usr/bin/env bun
/**
 * Usage:
 *   bun src/cli.ts --user octocat --output metrics.svg
 *
 * Every input of action.yml is also a flag (`--recent-activity-days 7`).
 * The token comes from `--token`, or else GITHUB_TOKEN / GH_TOKEN.
 * In the GitHub Action, inputs arrive as JSON in PROFILE_METRICS_INPUTS.
 */
import { parseArgs } from "node:util";
import { ConfigError, INPUTS, type InputName, readConfig } from "./config.ts";
import { GitHubClient } from "./github/client.ts";
import { generate, VERSION } from "./metrics.ts";
import { commitOutput, writeOutput } from "./output.ts";

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      ...Object.fromEntries(Object.keys(INPUTS).map((name) => [name, { type: "string" as const }])),
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
    strict: true,
  });
  if (values.help) {
    console.log(
      `profile-metrics ${VERSION}\n\nOptions:\n${Object.entries(INPUTS)
        .map(([name, value]) => `  --${name}${value ? ` (default: ${value})` : ""}`)
        .join("\n")}`,
    );
    return 0;
  }
  if (values.version) {
    console.log(VERSION);
    return 0;
  }

  const action = JSON.parse(process.env.PROFILE_METRICS_INPUTS || "{}") as Partial<
    Record<InputName, string>
  >;
  const config = readConfig((name) => {
    const flag = (values as Partial<Record<InputName, string>>)[name];
    if (typeof flag === "string") return flag;
    if (action[name]) return action[name];
    if (name === "token") return process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    return undefined;
  });

  const github = new GitHubClient({
    token: config.token,
    apiUrl: process.env.GITHUB_API_URL,
    graphqlUrl: process.env.GITHUB_GRAPHQL_URL,
  });
  const started = performance.now();
  const svg = await generate(github, config);
  await writeOutput(config.output, svg);
  console.log(
    `Rendered ${config.output} for ${config.user} in ${((performance.now() - started) / 1000).toFixed(1)}s`,
  );
  console.log(`API requests: ${github.requests.graphql} GraphQL, ${github.requests.rest} REST`);

  if (config.commit.enabled) {
    const committed = await commitOutput({ ...config.commit, path: config.output }, svg);
    console.log(
      committed
        ? `Committed ${config.output} to ${config.commit.repository}`
        : `${config.output} is already up to date`,
    );
  }
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  if (error instanceof ConfigError) console.error(`Invalid input: ${error.message}`);
  else console.error(error);
  process.exitCode = 1;
}
