import { isValidTimeZone } from "./render/format.ts";

export const SECTIONS = [
  "header",
  "activity",
  "community",
  "repositories",
  "recent-activity",
  "footer",
] as const;
export type Section = (typeof SECTIONS)[number];

export const ACTIVITY_TYPES = [
  "push",
  "pr",
  "review",
  "comment",
  "issue",
  "release",
  "ref/create",
  "ref/delete",
  "fork",
  "star",
  "wiki",
  "member",
  "public",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface Config {
  token: string;
  user: string;
  output: string;
  sections: Set<Section>;
  timezone: string | undefined;
  ignoredUsers: string[];
  repositories: {
    limit: number;
    forks: boolean;
    affiliations: string[];
  };
  recentActivity: {
    days: number;
    limit: number;
    load: number;
    visibility: "public" | "all";
    types: Set<ActivityType> | "all";
    skipped: string[];
    timestamps: boolean;
  };
  commit: {
    enabled: boolean;
    token: string;
    repository: string;
    branch: string | undefined;
    message: string;
  };
}

/** Every input, with its default. Names are the action inputs and the CLI flags. */
export const INPUTS = {
  token: "",
  user: "",
  output: "github-metrics.svg",
  sections: SECTIONS.join(", "),
  timezone: "",
  "ignored-users":
    "github-actions[bot], dependabot[bot], dependabot-preview[bot], actions-user, action@github.com",
  "repositories-limit": "100",
  "repositories-forks": "false",
  "repositories-affiliations": "owner",
  "recent-activity-days": "14",
  "recent-activity-limit": "5",
  "recent-activity-load": "300",
  "recent-activity-visibility": "public",
  "recent-activity-types": "all",
  "recent-activity-skipped-repositories": "",
  "recent-activity-timestamps": "false",
  commit: "false",
  "commit-token": "",
  "commit-repository": "",
  "commit-branch": "",
  "commit-message": "chore: update metrics [skip ci]",
} as const;
export type InputName = keyof typeof INPUTS;

export class ConfigError extends Error {
  override name = "ConfigError";
}

/** Reads every input with `get` (which returns undefined or "" when unset) and validates it. */
export function readConfig(get: (name: InputName) => string | undefined): Config {
  const input = (name: InputName): string => {
    const value = get(name)?.trim();
    return value ? value : INPUTS[name];
  };

  const token = input("token");
  if (!token) throw new ConfigError("`token` is required");
  const user = input("user");
  if (!user) throw new ConfigError("`user` is required");

  const sections = new Set<Section>();
  for (const name of list(input("sections"))) {
    if (!(SECTIONS as readonly string[]).includes(name))
      throw new ConfigError(`unknown section "${name}" (expected one of: ${SECTIONS.join(", ")})`);
    sections.add(name as Section);
  }

  const timezone = input("timezone") || undefined;
  if (timezone && !isValidTimeZone(timezone))
    throw new ConfigError(`unknown time zone "${timezone}"`);

  const visibility = input("recent-activity-visibility");
  if (visibility !== "public" && visibility !== "all")
    throw new ConfigError('`recent-activity-visibility` must be "public" or "all"');

  const typesInput = list(input("recent-activity-types"));
  let types: Set<ActivityType> | "all" = "all";
  if (!typesInput.includes("all")) {
    types = new Set();
    for (const type of typesInput) {
      if (!(ACTIVITY_TYPES as readonly string[]).includes(type))
        throw new ConfigError(
          `unknown activity type "${type}" (expected "all" or: ${ACTIVITY_TYPES.join(", ")})`,
        );
      types.add(type as ActivityType);
    }
  }

  const commitRepository = input("commit-repository");
  const commit = boolean(input("commit"), "commit");
  if (commit && !commitRepository)
    throw new ConfigError("`commit-repository` is required when `commit` is enabled");

  return {
    token,
    user,
    output: input("output"),
    sections,
    timezone,
    ignoredUsers: list(input("ignored-users")),
    repositories: {
      limit: integer(input("repositories-limit"), "repositories-limit", { min: 0, max: 1000 }),
      forks: boolean(input("repositories-forks"), "repositories-forks"),
      affiliations: list(input("repositories-affiliations")),
    },
    recentActivity: {
      days: integer(input("recent-activity-days"), "recent-activity-days", { min: 0, max: 90 }),
      limit: integer(input("recent-activity-limit"), "recent-activity-limit", { min: 1, max: 100 }),
      load: integer(input("recent-activity-load"), "recent-activity-load", { min: 1, max: 300 }),
      visibility,
      types,
      skipped: list(input("recent-activity-skipped-repositories")),
      timestamps: boolean(input("recent-activity-timestamps"), "recent-activity-timestamps"),
    },
    commit: {
      enabled: commit,
      token: input("commit-token") || token,
      repository: commitRepository,
      branch: input("commit-branch") || undefined,
      message: input("commit-message"),
    },
  };
}

/** Comma- or newline-separated list. */
function list(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function boolean(value: string, name: string): boolean {
  if (/^(true|yes|on|1)$/i.test(value)) return true;
  if (/^(false|no|off|0)$/i.test(value)) return false;
  throw new ConfigError(`\`${name}\` must be true or false, got "${value}"`);
}

function integer(value: string, name: string, { min, max }: { min: number; max: number }): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max)
    throw new ConfigError(
      `\`${name}\` must be an integer between ${min} and ${max}, got "${value}"`,
    );
  return n;
}
