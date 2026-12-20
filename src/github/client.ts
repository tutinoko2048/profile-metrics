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

export interface GraphQLError {
  message: string;
  type?: string;
  path?: (string | number)[];
}

export interface PartialData<T> {
  data: T;
  /** Fields the token may not read, with list indices as "*", such as "user.repositories.nodes.*.releases". They are null in `data`. */
  forbidden: string[];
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
    const { data, errors } = await this.#graphql<T>(query, variables);
    if (errors.length) throw graphqlError(errors);
    return data;
  }

  /**
   * Like `graphql`, but fields the token may not read (FORBIDDEN errors) come back as null
   * instead of failing the query. Fine-grained tokens and GITHUB_TOKEN cannot read some
   * fields of repositories they were not granted. Any other error throws.
   */
  async graphqlPartial<T>(
    query: string,
    variables: Record<string, unknown> = {},
  ): Promise<PartialData<T>> {
    const { data, errors } = await this.#graphql<T>(query, variables);
    if (errors.some((error) => error.type !== "FORBIDDEN")) throw graphqlError(errors);
    const forbidden = new Set(
      errors.map((error) =>
        (error.path ?? []).map((key) => (typeof key === "number" ? "*" : key)).join("."),
      ),
    );
    return { data, forbidden: [...forbidden] };
  }

  async #graphql<T>(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<{ data: T; errors: GraphQLError[] }> {
    this.requests.graphql++;
    const response = await this.#request(this.graphqlUrl, {
      method: "POST",
      body: JSON.stringify({ query, variables }),
    });
    const json = (await response.json()) as { data?: T | null; errors?: GraphQLError[] };
    if (!response.ok || json.data == null) {
      throw json.errors?.length
        ? graphqlError(json.errors, response.status)
        : new GitHubError(`GraphQL: ${response.status} ${response.statusText}`, response.status);
    }
    return { data: json.data, errors: json.errors ?? [] };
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

/** One error per distinct message, with where the first of each happened. */
function graphqlError(errors: GraphQLError[], status?: number): GitHubError {
  const messages = new Map<string, { path?: string; count: number }>();
  for (const error of errors) {
    const entry = messages.get(error.message);
    if (entry) entry.count++;
    else messages.set(error.message, { path: error.path?.join("."), count: 1 });
  }
  const parts = [...messages].map(([message, { path, count }]) => {
    const where = [path, count > 1 ? `and ${count - 1} more` : ""].filter(Boolean).join(", ");
    return where ? `${message} (${where})` : message;
  });
  return new GitHubError(`GraphQL: ${parts.join("; ")}`, status);
}

/** Server errors and secondary rate limits are worth retrying; other errors are not. */
function isRetryable(response: Response): boolean {
  if (response.status >= 500) return true;
  if (response.status === 429) return true;
  return response.status === 403 && response.headers.get("retry-after") !== null;
}
