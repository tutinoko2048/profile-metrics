import type { Config } from "../config.ts";
import type { GitHubClient, PartialData } from "../github/client.ts";

export interface License {
  name: string;
  spdxId: string | null;
  nickname: string | null;
}

export interface Profile {
  login: string;
  name: string | null;
  createdAt: Date;
  /** Avatar as a data URI, so the SVG does not load anything from the network. */
  avatar: string;
  followers: number;
  following: number;
  packages: number;
  starred: number;
  watching: number;
  sponsoring: number;
  sponsors: number;
  issueComments: number;
  organizations: number;
  contributedTo: number;
  commits: number;
  reviews: number;
  pullRequests: number;
  issues: number;
  /** Colors of the last 14 days of the contribution calendar. */
  calendar: string[];
  repositories: {
    total: number;
    forked: number;
    diskUsage: number;
    stargazers: number;
    forks: number;
    watchers: number;
    releases: number;
    favoriteLicense: License | null;
  };
  /** Whether the token can read private contributions (classic token with `repo` scope). */
  includesPrivate: boolean;
}

interface ProfileQuery {
  viewer: { login: string };
  user: {
    login: string;
    name: string | null;
    createdAt: string;
    avatarUrl: string;
    followers: Count;
    following: Count;
    packages: Count;
    starredRepositories: Count;
    watching: Count;
    sponsorshipsAsSponsor: Count;
    sponsorshipsAsMaintainer: Count;
    issueComments: Count;
    organizations: Count;
    repositoriesContributedTo: Count;
    repositories: { totalCount: number; totalDiskUsage: number };
    contributionsCollection: {
      totalCommitContributions: number;
      restrictedContributionsCount: number;
      totalIssueContributions: number;
      totalPullRequestContributions: number;
      totalPullRequestReviewContributions: number;
    };
    calendar: {
      contributionCalendar: { weeks: { contributionDays: { color: string }[] }[] };
    };
  } | null;
}

interface RepositoriesQuery {
  user: {
    repositories: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      /** A node, or any of its fields, is null when the token may not read it. */
      nodes: ({
        isFork: boolean;
        forkCount: number | null;
        watchers: Count | null;
        stargazers: Count | null;
        releases: Count | null;
        licenseInfo: License | null;
      } | null)[];
    };
  };
}

interface Count {
  totalCount: number;
}

const COUNTS = [
  "followers",
  "following",
  "packages",
  "starredRepositories",
  "watching",
  "sponsorshipsAsSponsor",
  "sponsorshipsAsMaintainer",
  "issueComments",
  "organizations",
  "repositoriesContributedTo(includeUserRepositories: true)",
]
  .map((field) => `${field} { totalCount }`)
  .join("\n");

const PROFILE_QUERY = /* GraphQL */ `
  query Profile($login: String!, $from: DateTime!, $to: DateTime!, $affiliations: [RepositoryAffiliation]) {
    viewer { login }
    user(login: $login) {
      login
      name
      createdAt
      avatarUrl(size: 40)
      ${COUNTS}
      repositories(ownerAffiliations: $affiliations) { totalCount totalDiskUsage }
      contributionsCollection {
        totalCommitContributions
        restrictedContributionsCount
        totalIssueContributions
        totalPullRequestContributions
        totalPullRequestReviewContributions
      }
      calendar: contributionsCollection(from: $from, to: $to) {
        contributionCalendar { weeks { contributionDays { color } } }
      }
    }
  }
`;

function repositoriesQuery({ forks, viewer }: { forks: boolean; viewer: boolean }): string {
  const filters = [
    "ownerAffiliations: $affiliations",
    viewer ? "affiliations: $affiliations" : "",
    forks ? "" : "isFork: false",
  ]
    .filter(Boolean)
    .join(", ");
  return /* GraphQL */ `
    query Repositories($login: String!, $first: Int!, $after: String, $affiliations: [RepositoryAffiliation]) {
      user(login: $login) {
        repositories(first: $first, after: $after, ${filters}, orderBy: {field: UPDATED_AT, direction: DESC}) {
          pageInfo { hasNextPage endCursor }
          nodes {
            isFork
            forkCount
            watchers { totalCount }
            stargazers { totalCount }
            releases { totalCount }
            licenseInfo { name spdxId nickname }
          }
        }
      }
    }
  `;
}

export async function fetchProfile(
  github: GitHubClient,
  config: Pick<Config, "user" | "repositories">,
  now = new Date(),
): Promise<Profile> {
  const login = config.user;
  const affiliations = config.repositories.affiliations.map((affiliation) =>
    affiliation.toUpperCase(),
  );
  const { viewer, user } = await github.graphql<ProfileQuery>(PROFILE_QUERY, {
    login,
    from: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString(),
    to: now.toISOString(),
    affiliations: affiliations.length ? affiliations : null,
  });
  if (!user) throw new Error(`user "${login}" not found`);

  const [repositories, searchedCommits, containerPackages, includesPrivate, avatar] =
    await Promise.all([
      fetchRepositories(github, {
        login,
        affiliations,
        limit: config.repositories.limit,
        forks: config.repositories.forks,
        viewer: viewer.login.toLowerCase() === login.toLowerCase(),
      }),
      countCommits(github, login),
      countContainerPackages(github, login),
      readsPrivateContributions(github),
      fetchAvatar(user.avatarUrl),
    ]);

  const contributions = user.contributionsCollection;
  const commits =
    Math.max(searchedCommits, contributions.totalCommitContributions) +
    contributions.restrictedContributionsCount;

  return {
    login: user.login,
    name: user.name,
    createdAt: new Date(user.createdAt),
    avatar,
    followers: user.followers.totalCount,
    following: user.following.totalCount,
    packages: user.packages.totalCount + containerPackages,
    starred: user.starredRepositories.totalCount,
    watching: user.watching.totalCount,
    sponsoring: user.sponsorshipsAsSponsor.totalCount,
    sponsors: user.sponsorshipsAsMaintainer.totalCount,
    issueComments: user.issueComments.totalCount,
    organizations: user.organizations.totalCount,
    contributedTo: user.repositoriesContributedTo.totalCount,
    commits,
    reviews: contributions.totalPullRequestReviewContributions,
    pullRequests: contributions.totalPullRequestContributions,
    issues: contributions.totalIssueContributions,
    calendar: user.calendar.contributionCalendar.weeks
      .flatMap((week) => week.contributionDays)
      .slice(-14)
      .map((day) => day.color),
    repositories: {
      total: user.repositories.totalCount,
      diskUsage: user.repositories.totalDiskUsage * 1000,
      ...repositories,
    },
    includesPrivate,
  };
}

async function fetchRepositories(
  github: GitHubClient,
  options: {
    login: string;
    affiliations: string[];
    limit: number;
    forks: boolean;
    viewer: boolean;
  },
): Promise<Omit<Profile["repositories"], "total" | "diskUsage">> {
  const totals = { forked: 0, stargazers: 0, forks: 0, watchers: 0, releases: 0 };
  const licenses = new Map<string, { license: License; count: number }>();
  const query = repositoriesQuery(options);

  const forbidden = new Set<string>();
  let after: string | null = null;
  let fetched = 0;
  while (fetched < options.limit) {
    const { data: response, forbidden: denied }: PartialData<RepositoriesQuery> =
      await github.graphqlPartial<RepositoriesQuery>(query, {
        login: options.login,
        first: Math.min(100, options.limit - fetched),
        after,
        affiliations: options.affiliations.length ? options.affiliations : null,
      });
    for (const path of denied) forbidden.add(path);
    const page: RepositoriesQuery["user"]["repositories"] = response.user.repositories;
    for (const repository of page.nodes) {
      if (!repository) continue;
      totals.stargazers += repository.stargazers?.totalCount ?? 0;
      totals.forks += repository.forkCount ?? 0;
      totals.watchers += repository.watchers?.totalCount ?? 0;
      totals.releases += repository.releases?.totalCount ?? 0;
      if (repository.isFork) totals.forked++;
      const license = repository.licenseInfo;
      if (license?.spdxId) {
        const entry = licenses.get(license.spdxId) ?? { license, count: 0 };
        entry.count++;
        licenses.set(license.spdxId, entry);
      }
    }
    fetched += page.nodes.length;
    if (!page.pageInfo.hasNextPage || !page.pageInfo.endCursor || page.nodes.length === 0) break;
    after = page.pageInfo.endCursor;
  }

  if (forbidden.size) {
    console.warn(
      `repositories: the token may not read ${[...forbidden].join(", ")}; those are left out of the totals`,
    );
  }

  // The first license with the highest count wins, as in lowlighter/metrics
  let favorite: { license: License; count: number } | undefined;
  for (const entry of licenses.values()) {
    if (!favorite || entry.count > favorite.count) favorite = entry;
  }
  return { ...totals, favoriteLicense: favorite?.license ?? null };
}

/** Commits over the whole account lifetime (the GraphQL count only covers the last year). */
async function countCommits(github: GitHubClient, login: string): Promise<number> {
  try {
    const { data } = await github.rest<{ total_count: number }>(
      `/search/commits?q=${encodeURIComponent(`author:${login}`)}&per_page=1`,
    );
    return data.total_count;
  } catch {
    return 0;
  }
}

/** Container packages on ghcr.io are missing from the GraphQL count. Needs `read:packages`. */
async function countContainerPackages(github: GitHubClient, login: string): Promise<number> {
  try {
    const { data } = await github.rest<unknown[]>(
      `/users/${encodeURIComponent(login)}/packages?package_type=container&per_page=100`,
    );
    return data.length;
  } catch {
    return 0;
  }
}

async function readsPrivateContributions(github: GitHubClient): Promise<boolean> {
  try {
    const { headers } = await github.rest("/rate_limit");
    const scopes =
      headers
        .get("x-oauth-scopes")
        ?.split(",")
        .map((scope) => scope.trim()) ?? [];
    return scopes.includes("repo");
  } catch {
    return false;
  }
}

const BLANK_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function fetchAvatar(url: string): Promise<string> {
  try {
    const response = await fetch(url);
    if (!response.ok) return BLANK_PNG;
    const type = response.headers.get("content-type") ?? "image/png";
    const bytes = Buffer.from(await response.arrayBuffer()).toString("base64");
    return `data:${type};base64,${bytes}`;
  } catch {
    return BLANK_PNG;
  }
}
