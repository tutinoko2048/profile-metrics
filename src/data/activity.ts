import type { ActivityType, Config } from "../config.ts";
import type { GitHubClient } from "../github/client.ts";

interface Base<T extends ActivityType> {
  type: T;
  actor: string;
  repo: string;
  timestamp: Date;
}

export interface Commit {
  sha: string;
  message: string;
}

export type ActivityEvent =
  | (Base<"push"> & { size: number; branch: string | null; commits: Commit[] })
  | (Base<"pr"> & {
      action: "opened" | "closed" | "merged";
      user: string;
      number: number;
      title: string;
      lines: { added: number; deleted: number };
      files: { changed: number };
    })
  | (Base<"review"> & { user: string; number: number; title: string })
  | (Base<"comment"> & {
      on: "pr" | "issue" | "commit";
      user: string;
      number: number | string;
      title: string;
      body: string;
    })
  | (Base<"issue"> & {
      action: "opened" | "closed" | "reopened";
      user: string;
      number: number;
      title: string;
    })
  | (Base<"release"> & { name: string; prerelease: boolean; draft: boolean })
  | (Base<"ref/create" | "ref/delete"> & { ref: { name: string | null; type: string } })
  | (Base<"fork"> & { forked: string })
  | Base<"star">
  | (Base<"wiki"> & { pages: string[] })
  | (Base<"member"> & { user: string })
  | Base<"public">;

/** An event as returned by the Events API. Payloads are trimmed (since October 2025). */
interface RawEvent {
  type: string;
  public: boolean;
  created_at: string;
  actor: { login: string };
  repo: { name: string };
  // oxlint-disable-next-line no-explicit-any
  payload: any;
}

interface PullRequest {
  user: { login: string };
  title: string;
  additions: number;
  deletions: number;
  changed_files: number;
  merged: boolean;
}

interface ApiCommit {
  sha: string;
  commit: { author: { email: string } | null; message: string };
}

type Options = Pick<Config, "user" | "ignoredUsers" | "recentActivity">;

export async function fetchActivity(
  github: GitHubClient,
  config: Options,
  now = new Date(),
): Promise<ActivityEvent[]> {
  const { user: login, recentActivity: options } = config;
  const events = await loadEvents(github, login, options.load);

  const since = options.days > 0 ? now.getTime() - options.days * 24 * 60 * 60 * 1000 : -Infinity;
  const candidates = events.filter(
    (event) =>
      event.actor.login.toLowerCase() === login.toLowerCase() &&
      new Date(event.created_at).getTime() > since &&
      (options.visibility === "all" || event.public) &&
      !isSkipped(event.repo.name, options.skipped),
  );

  const parser = new EventParser(github, config.ignoredUsers);
  const activity: ActivityEvent[] = [];
  // Parse one by one so that extra API calls are only made for events that are displayed
  for (const event of candidates) {
    if (activity.length >= options.limit) break;
    const parsed = await parser.parse(event);
    if (parsed && (options.types === "all" || options.types.has(parsed.type)))
      activity.push(parsed);
  }
  return activity;
}

async function loadEvents(github: GitHubClient, login: string, load: number): Promise<RawEvent[]> {
  const events: RawEvent[] = [];
  for (let page = 1; page <= Math.ceil(load / 100); page++) {
    try {
      const { data } = await github.rest<RawEvent[]>(
        `/users/${encodeURIComponent(login)}/events?per_page=100&page=${page}`,
      );
      events.push(...data);
      if (data.length < 100) break;
    } catch {
      // The API stops paginating after 300 events
      break;
    }
  }
  // The API does not always return events in chronological order
  return events
    .slice(0, load)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

/** Whether a repository matches the skipped list ("repo" or "owner/repo", case-insensitive). */
function isSkipped(repo: string, skipped: string[]): boolean {
  const full = repo.toLowerCase();
  const name = full.split("/")[1];
  return skipped.some((entry) => {
    const value = entry.toLowerCase();
    return value.includes("/") ? value === full : value === name;
  });
}

class EventParser {
  readonly #pulls = new Map<string, Promise<PullRequest | null>>();

  constructor(
    readonly github: GitHubClient,
    readonly ignored: string[],
  ) {}

  #ignored(user: string | undefined): boolean {
    if (!user) return false;
    return this.ignored.some((entry) => entry.toLowerCase() === user.toLowerCase());
  }

  #pull(repo: string, number: number): Promise<PullRequest | null> {
    const key = `${repo}#${number}`;
    let pull = this.#pulls.get(key);
    if (!pull) {
      pull = this.github
        .rest<PullRequest>(`/repos/${repo}/pulls/${number}`)
        .then(({ data }) => data)
        .catch(() => null);
      this.#pulls.set(key, pull);
    }
    return pull;
  }

  async #pushed(
    repo: string,
    before: string | undefined,
    head: string,
  ): Promise<{ size: number; commits: ApiCommit[] }> {
    try {
      if (!before || /^0+$/.test(before)) {
        const { data } = await this.github.rest<ApiCommit>(`/repos/${repo}/commits/${head}`);
        return { size: 1, commits: [data] };
      }
      const { data } = await this.github.rest<{ total_commits: number; commits: ApiCommit[] }>(
        `/repos/${repo}/compare/${before}...${head}`,
      );
      // The Events API used to list at most 20 commits
      return { size: data.total_commits, commits: data.commits.slice(-20) };
    } catch {
      return { size: 0, commits: [] };
    }
  }

  async parse(event: RawEvent): Promise<ActivityEvent | null> {
    const base = {
      actor: event.actor.login,
      repo: event.repo.name,
      timestamp: new Date(event.created_at),
    };
    const payload = event.payload ?? {};

    switch (event.type) {
      case "PushEvent": {
        let size: number;
        let commits: ApiCommit[];
        if (Array.isArray(payload.commits)) {
          // Legacy payload, still returned by some GitHub Enterprise Server versions
          size = payload.size;
          commits = payload.commits.map(
            (commit: { sha: string; message: string; author: { email: string } }) => ({
              sha: commit.sha,
              commit: { author: commit.author, message: commit.message },
            }),
          );
        } else {
          ({ size, commits } = await this.#pushed(base.repo, payload.before, payload.head));
        }
        commits = commits.filter((commit) => !this.#ignored(commit.commit.author?.email));
        if (!commits.length) return null;
        // A merge of the base branch is shown alone
        if (commits.at(-1)?.commit.message.startsWith("Merge branch ")) commits = commits.slice(-1);
        return {
          type: "push",
          ...base,
          size,
          branch: /refs.heads.(?<branch>.*)/.exec(payload.ref ?? "")?.groups?.branch ?? null,
          commits: commits
            .reverse()
            .map(({ sha, commit }) => ({ sha: sha.slice(0, 7), message: commit.message })),
        };
      }
      case "PullRequestEvent": {
        if (!["opened", "closed", "merged"].includes(payload.action)) return null;
        const pr: PullRequest | null = payload.pull_request?.user
          ? payload.pull_request
          : await this.#pull(base.repo, payload.pull_request?.number ?? payload.number);
        if (!pr || this.#ignored(pr.user.login)) return null;
        const merged = payload.action === "merged" || (payload.action === "closed" && pr.merged);
        return {
          type: "pr",
          ...base,
          action: merged ? "merged" : payload.action === "opened" ? "opened" : "closed",
          user: pr.user.login,
          number: payload.pull_request?.number ?? payload.number,
          title: pr.title,
          lines: { added: pr.additions, deleted: pr.deletions },
          files: { changed: pr.changed_files },
        };
      }
      case "PullRequestReviewEvent": {
        const number: number = payload.pull_request?.number;
        const pr = payload.pull_request?.user
          ? payload.pull_request
          : await this.#pull(base.repo, number);
        if (!pr || this.#ignored(pr.user.login)) return null;
        return { type: "review", ...base, user: pr.user.login, number, title: pr.title };
      }
      case "PullRequestReviewCommentEvent": {
        if (payload.action !== "created") return null;
        const number: number = payload.pull_request?.number;
        const pr = payload.pull_request?.user
          ? payload.pull_request
          : await this.#pull(base.repo, number);
        if (!pr || this.#ignored(pr.user.login)) return null;
        return {
          type: "comment",
          ...base,
          on: "pr",
          user: pr.user.login,
          number,
          title: pr.title,
          body: payload.comment?.body ?? "",
        };
      }
      case "IssueCommentEvent": {
        if (payload.action !== "created") return null;
        const issue = payload.issue;
        if (!issue || this.#ignored(issue.user?.login)) return null;
        return {
          type: "comment",
          ...base,
          on: "issue",
          user: issue.user.login,
          number: issue.number,
          title: issue.title,
          body: payload.comment?.body ?? "",
        };
      }
      case "CommitCommentEvent": {
        const comment = payload.comment;
        if (!comment || this.#ignored(comment.user?.login)) return null;
        return {
          type: "comment",
          ...base,
          on: "commit",
          user: comment.user.login,
          number: String(comment.commit_id).slice(0, 7),
          title: "",
          body: comment.body ?? "",
        };
      }
      case "IssuesEvent": {
        if (!["opened", "closed", "reopened"].includes(payload.action)) return null;
        const issue = payload.issue;
        if (!issue || this.#ignored(issue.user?.login)) return null;
        return {
          type: "issue",
          ...base,
          action: payload.action,
          user: issue.user.login,
          number: issue.number,
          title: issue.title,
        };
      }
      case "ReleaseEvent": {
        if (payload.action !== "published") return null;
        const release = payload.release ?? {};
        return {
          type: "release",
          ...base,
          name: release.name || release.tag_name,
          prerelease: !!release.prerelease,
          draft: !!release.draft,
        };
      }
      case "CreateEvent":
        return { type: "ref/create", ...base, ref: { name: payload.ref, type: payload.ref_type } };
      case "DeleteEvent":
        return { type: "ref/delete", ...base, ref: { name: payload.ref, type: payload.ref_type } };
      case "ForkEvent":
        return { type: "fork", ...base, forked: payload.forkee?.full_name ?? "" };
      case "WatchEvent":
        return payload.action === "started" ? { type: "star", ...base } : null;
      case "GollumEvent":
        return {
          type: "wiki",
          ...base,
          pages: (payload.pages ?? []).map((page: { title: string }) => page.title),
        };
      case "MemberEvent": {
        if (payload.action !== "added") return null;
        const user = payload.member?.login;
        if (!user || this.#ignored(user)) return null;
        return { type: "member", ...base, user };
      }
      case "PublicEvent":
        return { type: "public", ...base };
      default:
        return null;
    }
  }
}
