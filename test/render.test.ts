import { describe, expect, test } from "bun:test";
import type { ActivityEvent } from "../src/data/activity.ts";
import type { Profile } from "../src/data/profile.ts";
import { measureHeight } from "../src/render/measure.ts";
import { classic } from "../src/themes/classic/index.tsx";
import { testConfig } from "./helpers.ts";

const NOW = new Date("2026-12-20T07:51:30Z");

const PROFILE: Profile = {
  login: "octocat",
  name: "The Octocat",
  createdAt: new Date("2018-08-01T00:00:00Z"),
  avatar:
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  followers: 126,
  following: 104,
  packages: 0,
  starred: 332,
  watching: 49,
  sponsoring: 0,
  sponsors: 1,
  issueComments: 106,
  organizations: 11,
  contributedTo: 91,
  commits: 7917,
  reviews: 29,
  pullRequests: 178,
  issues: 55,
  calendar: ["#216e39", "#30a14e", "#ebedf0", "#9be9a8"],
  repositories: {
    total: 101,
    forked: 0,
    diskUsage: 436_000_000,
    stargazers: 225,
    forks: 46,
    watchers: 51,
    releases: 258,
    favoriteLicense: { name: "MIT License", spdxId: "MIT", nickname: null },
  },
  includesPrivate: true,
};

const ACTIVITY: ActivityEvent[] = [
  {
    type: "pr",
    actor: "octocat",
    repo: "octocat/hello",
    timestamp: NOW,
    action: "merged",
    user: "octocat",
    number: 4,
    title: "fix: Recent activity のエラーを直す <b>",
    lines: { added: 2, deleted: 2 },
    files: { changed: 1 },
  },
  {
    type: "push",
    actor: "octocat",
    repo: "octocat/hello",
    timestamp: NOW,
    size: 2,
    branch: "main",
    commits: [
      { sha: "1e57faa", message: "Merge pull request #1 from octocat/chore" },
      { sha: "73c195a", message: "chore: pin action" },
    ],
  },
  {
    type: "ref/create",
    actor: "octocat",
    repo: "octocat/hello",
    timestamp: NOW,
    ref: { name: "fix/x", type: "branch" },
  },
  {
    type: "comment",
    actor: "octocat",
    repo: "octocat/hello",
    timestamp: NOW,
    on: "issue",
    user: "someone",
    number: 9,
    title: "Question",
    body: "Try `bun test`",
  },
];

function render(sections?: string, activity: ActivityEvent[] | Error | null = ACTIVITY): string {
  const config = testConfig({ timezone: "Asia/Tokyo", ...(sections ? { sections } : {}) });
  return String(classic({ config, profile: PROFILE, activity, now: NOW, version: "0.0.0" }));
}

describe("classic theme", () => {
  test("renders every section", () => {
    expect(render()).toMatchSnapshot();
  });

  test("renders only the selected sections", () => {
    const svg = render("header, footer");
    expect(svg).toContain("Joined GitHub 8 years ago");
    expect(svg).toContain("Last updated 20 Dec 2026, 16:51:30 (timezone Asia/Tokyo)");
    expect(svg).not.toContain("Community stats");
    expect(svg).not.toContain("Recent activity");
  });

  test("shows activity errors and empty activity", () => {
    expect(render("recent-activity", new Error("Unexpected error"))).toContain("Unexpected error");
    expect(render("recent-activity", [])).toContain("No recent activity");
  });
});

// Needs a browser: Chrome, Chromium, Edge or Brave (or WebKit on macOS)
describe("measure", () => {
  test("measures the rendered height with padding", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="99999"><foreignObject x="0" y="0" width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="height:150px;margin:0"></div><div xmlns="http://www.w3.org/1999/xhtml" id="metrics-end"></div></foreignObject></svg>`;
    // ceil(150 × 1.11 + 8) = ceil(174.5)
    expect(await measureHeight(svg)).toBe(175);
  }, 60_000);

  test("the classic theme parses as XML in a browser", async () => {
    // A parse error replaces the document, so #metrics-end would not be found
    expect(await measureHeight(render())).toBeGreaterThan(500);
  }, 60_000);

  test("measures lines as tall as Segoe UI sets them, whatever fonts this machine has", async () => {
    const lines = Array.from({ length: 20 }, (_, i) => `line ${i}`).join("<br/>");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="99999"><style>svg { font-family: Arial, sans-serif; font-size: 14px; }</style><foreignObject x="0" y="0" width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="margin:0">${lines}</div><div xmlns="http://www.w3.org/1999/xhtml" id="metrics-end"></div></foreignObject></svg>`;
    // Segoe UI lines are (2210 + 514) / 2048 × 14 = 18.6 px, 19 px once Chrome rounds the
    // ascent and descent; Arial's are 16 px, which would make this about 50 px shorter
    const height = await measureHeight(svg);
    expect(height).toBeGreaterThanOrEqual(Math.ceil(20 * 18.5 * 1.11 + 8));
    expect(height).toBeLessThanOrEqual(Math.ceil(20 * 19.5 * 1.11 + 8));
  }, 60_000);

  test("reports why an invalid image cannot be measured", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>&</div></foreignObject></svg>`;
    await expect(measureHeight(svg)).rejects.toThrow("could not measure the image: invalid SVG");
  }, 60_000);
});
