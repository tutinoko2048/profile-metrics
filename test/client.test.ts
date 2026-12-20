import { describe, expect, test } from "bun:test";
import { mockGitHub } from "./helpers.ts";

const forbidden = (index: number) => ({
  type: "FORBIDDEN",
  message: "Resource not accessible by integration",
  path: ["user", "repositories", "nodes", index, "releases"],
});

const partialResponse = {
  data: {
    user: {
      repositories: {
        nodes: [{ releases: null }, { releases: null }, { releases: { totalCount: 1 } }],
      },
    },
  },
  errors: [forbidden(0), forbidden(1)],
};

describe("GitHub GraphQL client", () => {
  test("graphqlPartial returns the data and the fields the token may not read", async () => {
    const { github } = mockGitHub({ "graphql Repositories": () => partialResponse });
    const { data, forbidden: fields } = await github.graphqlPartial("query Repositories { x }");
    expect(data).toEqual(partialResponse.data);
    expect(fields).toEqual(["user.repositories.nodes.*.releases"]);
  });

  test("graphql throws one message per distinct error, with where it happened", async () => {
    const { github } = mockGitHub({ "graphql Repositories": () => partialResponse });
    await expect(github.graphql("query Repositories { x }")).rejects.toThrow(
      "GraphQL: Resource not accessible by integration (user.repositories.nodes.0.releases, and 1 more)",
    );
  });

  test("graphqlPartial still throws errors other than FORBIDDEN", async () => {
    const { github } = mockGitHub({
      "graphql Repositories": () => ({
        data: null,
        errors: [{ type: "NOT_FOUND", message: "Could not resolve to a User", path: ["user"] }],
      }),
    });
    await expect(github.graphqlPartial("query Repositories { x }")).rejects.toThrow(
      "GraphQL: Could not resolve to a User (user)",
    );
  });
});
