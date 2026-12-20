import { type Config, type InputName, readConfig } from "../src/config.ts";
import { GitHubClient } from "../src/github/client.ts";

type Route = (url: URL, init: RequestInit) => unknown;

/** A config for user "octocat", with the given inputs on top of the defaults. */
export function testConfig(inputs: Partial<Record<InputName, string>> = {}): Config {
  const all: Partial<Record<InputName, string>> = { token: "t", user: "octocat", ...inputs };
  return readConfig((name) => all[name]);
}

/**
 * A GitHubClient whose requests are answered by `routes`, keyed by "METHOD /path".
 * GraphQL requests are keyed by "graphql <operation name>". Unknown requests fail the test.
 * A route returns a Response, or a value sent as JSON.
 */
export function mockGitHub(routes: Record<string, Route>): {
  github: GitHubClient;
  calls: string[];
} {
  const calls: string[] = [];
  const fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(input);
    let key = `${init.method ?? "GET"} ${url.pathname}`;
    if (url.pathname === "/graphql" && typeof init.body === "string") {
      const { query } = JSON.parse(init.body) as { query: string };
      key = `graphql ${/query\s+(\w+)/.exec(query)?.[1]}`;
    }
    calls.push(key);
    const route = routes[key];
    if (!route) throw new Error(`unexpected request: ${key}`);
    const result = await route(url, init);
    if (result instanceof Response) return result;
    return Response.json(result);
  }) as typeof globalThis.fetch;
  return { github: new GitHubClient({ token: "test", fetch, retryDelay: 0 }), calls };
}
