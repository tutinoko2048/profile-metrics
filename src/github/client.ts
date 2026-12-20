/** GitHub REST and GraphQL client built on fetch. */

export class GitHubError extends Error {
  override name = "GitHubError";
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface RestResponse<T> {
  data: T;
  headers: Headers;
  status: number;
}

export interface GitHubClientOptions {
  token: string;
  apiUrl?: string;
  graphqlUrl?: string;
  fetch?: typeof fetch;
  /** Wait before a retry, in milliseconds. Tests pass 0. */
  retryDelay?: number;
}

const MAX_ATTEMPTS = 3;

export class GitHubClient {
  readonly apiUrl: string;
  readonly graphqlUrl: string;
  readonly requests = { rest: 0, graphql: 0 };
  readonly #token: string;
  readonly #fetch: typeof fetch;
  readonly #retryDelay: number;

  constructor({ token, apiUrl, graphqlUrl, fetch: fetchImpl, retryDelay }: GitHubClientOptions) {
    this.apiUrl = (apiUrl ?? "https://api.github.com").replace(/\/$/, "");
    this.graphqlUrl = graphqlUrl ?? `${this.apiUrl}/graphql`;
    this.#token = token;
    this.#fetch = fetchImpl ?? fetch;
    this.#retryDelay = retryDelay ?? 1000;
  }

  /** Calls a REST endpoint. `path` starts with "/", as in "/users/octocat/events". */
  async rest<T>(
    path: string,
    { method = "GET", body }: { method?: string; body?: unknown } = {},
  ): Promise<RestResponse<T>> {
    this.requests.rest++;
    const response = await this.#request(`${this.apiUrl}${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const data = (text ? JSON.parse(text) : undefined) as T;
    if (!response.ok) {
      const message = (data as { message?: string } | undefined)?.message ?? response.statusText;
      throw new GitHubError(`${method} ${path}: ${response.status} ${message}`, response.status);
    }
    return { data, headers: response.headers, status: response.status };
  }

  /** Runs a GraphQL query and returns its `data`. Any error in the response throws. */
  async graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    this.requests.graphql++;
    const response = await this.#request(this.graphqlUrl, {
      method: "POST",
      body: JSON.stringify({ query, variables }),
    });
    const json = (await response.json()) as { data?: T; errors?: { message: string }[] };
    if (!response.ok || json.errors?.length) {
      const message = json.errors?.map((error) => error.message).join("; ") ?? response.statusText;
      throw new GitHubError(`GraphQL: ${message}`, response.status);
    }
    return json.data as T;
  }

  async #request(url: string, init: { method: string; body?: string }): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      const response = await this.#fetch(url, {
        ...init,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${this.#token}`,
          "Content-Type": "application/json",
          "User-Agent": "profile-metrics",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
      if (attempt >= MAX_ATTEMPTS || !isRetryable(response)) return response;
      await response.body?.cancel();
      const retryAfter = Number(response.headers.get("retry-after"));
      const delay =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : this.#retryDelay * attempt;
      await Bun.sleep(this.#retryDelay === 0 ? 0 : delay);
    }
  }
}

/** Server errors and secondary rate limits are worth retrying; other errors are not. */
function isRetryable(response: Response): boolean {
  if (response.status >= 500) return true;
  if (response.status === 429) return true;
  return response.status === 403 && response.headers.get("retry-after") !== null;
}
