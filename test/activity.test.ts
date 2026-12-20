import { expect, test } from "bun:test";
import { fetchActivity } from "../src/data/activity.ts";
import { mockGitHub, testConfig as config } from "./helpers.ts";

const NOW = new Date("2026-12-20T12:00:00Z");

/** An event shaped like the trimmed Events API payloads (since October 2025). */
function event(type: string, created_at: string, payload: object, extra: object = {}) {
  return {
    type,
    created_at,
    public: true,
    actor: { login: "octocat" },
    repo: { name: "octocat/hello" },
    payload,
    ...extra,
  };
}

const EVENTS = [
  event("PushEvent", "2026-12-20T10:00:00Z", {
    ref: "refs/heads/main",
    before: "aaa",
    head: "bbb",
  }),
  event("PullRequestEvent", "2026-12-20T11:00:00Z", {
    action: "merged",
    number: 7,
    pull_request: { id: 1, number: 7, url: "", head: {}, base: {} },
  }),
  event("PullRequestEvent", "2026-12-20T09:00:00Z", {
    action: "opened",
    number: 7,
    pull_request: { id: 1, number: 7, url: "", head: {}, base: {} },
  }),
  event("WatchEvent", "2026-12-19T09:00:00Z", { action: "started" }, { public: false }),
  event("IssuesEvent", "2026-12-01T09:00:00Z", {
    action: "opened",
    issue: { number: 1, title: "old", user: { login: "octocat" } },
  }),
];

const PULL = {
  user: { login: "octocat" },
  title: "Add feature",
  additions: 10,
  deletions: 2,
  changed_files: 3,
  merged: true,
};

const COMPARE = {
  total_commits: 2,
  commits: [
    { sha: "1111111aaaa", commit: { author: { email: "me@example.com" }, message: "first" } },
    { sha: "2222222bbbb", commit: { author: { email: "action@github.com" }, message: "bot" } },
    { sha: "3333333cccc", commit: { author: { email: "me@example.com" }, message: "second" } },
  ],
};

function routes() {
  return mockGitHub({
    "GET /users/octocat/events": () => EVENTS,
    "GET /repos/octocat/hello/pulls/7": () => PULL,
    "GET /repos/octocat/hello/compare/aaa...bbb": () => COMPARE,
  });
}

test("restores trimmed payloads, sorts by date and filters", async () => {
  const { github, calls } = routes();
  const events = await fetchActivity(github, config(), NOW);

  expect(events.map((e) => e.type)).toEqual(["pr", "push", "pr"]);
  expect(events[0]).toMatchObject({
    action: "merged",
    number: 7,
    title: "Add feature",
    lines: { added: 10, deleted: 2 },
    files: { changed: 3 },
  });
  expect(events[1]).toMatchObject({
    size: 2,
    branch: "main",
    // newest first, without the ignored bot commit
    commits: [
      { sha: "3333333", message: "second" },
      { sha: "1111111", message: "first" },
    ],
  });
  expect(events[2]).toMatchObject({ action: "opened", title: "Add feature" });
  // The pull request is fetched once for both events
  expect(calls.filter((call) => call.includes("/pulls/"))).toHaveLength(1);
});

test("stops calling the API once the limit is reached", async () => {
  const { github, calls } = routes();
  const events = await fetchActivity(github, config({ "recent-activity-limit": "1" }), NOW);
  expect(events).toHaveLength(1);
  expect(calls).not.toContain("GET /repos/octocat/hello/compare/aaa...bbb");
});

test("shows private events only with visibility all", async () => {
  const { github } = routes();
  const events = await fetchActivity(
    github,
    config({ "recent-activity-visibility": "all", "recent-activity-types": "star" }),
    NOW,
  );
  expect(events.map((e) => e.type)).toEqual(["star"]);
});

test("keeps events older than the window out, unless days is 0", async () => {
  const { github } = routes();
  const types = { "recent-activity-types": "issue", "recent-activity-limit": "10" };
  expect(await fetchActivity(github, config(types), NOW)).toEqual([]);
  expect(
    await fetchActivity(github, config({ ...types, "recent-activity-days": "0" }), NOW),
  ).toHaveLength(1);
});

test("skips a push whose commits cannot be loaded", async () => {
  const { github } = mockGitHub({
    "GET /users/octocat/events": () => [EVENTS[0]],
    "GET /repos/octocat/hello/compare/aaa...bbb": () => new Response("{}", { status: 404 }),
  });
  expect(await fetchActivity(github, config(), NOW)).toEqual([]);
});
