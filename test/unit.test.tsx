import { describe, expect, test } from "bun:test";
import { ConfigError, type InputName, readConfig } from "../src/config.ts";
import { formatBytes, formatDateTime, registration, s } from "../src/render/format.ts";
import { raw } from "../src/render/jsx-runtime.ts";
import { inlineMarkdown } from "../src/render/markdown.ts";
import { withHeight } from "../src/render/measure.ts";

describe("jsx runtime", () => {
  test("escapes text and attributes", () => {
    const value = `<script>&"`;
    expect(String(<div title={value}>{value}</div>)).toBe(
      `<div title="&lt;script&gt;&amp;&quot;">&lt;script&gt;&amp;&quot;</div>`,
    );
  });

  test("drops characters that are invalid in XML", () => {
    expect(String(<span>{"a\u0000b\u001Fc"}</span>)).toBe("<span>abc</span>");
  });

  test("self-closes only void and SVG shape elements", () => {
    expect(String(<div />)).toBe("<div></div>");
    expect(String(<img src="a" />)).toBe(`<img src="a"/>`);
    expect(String(<rect x={1} />)).toBe(`<rect x="1"/>`);
  });

  test("keeps raw markup and skips empty values", () => {
    expect(
      String(
        <p hidden={false} data-x={null}>
          {[raw("<b>x</b>"), null, false, 0]}
        </p>,
      ),
    ).toBe("<p><b>x</b>0</p>");
  });
});

describe("format", () => {
  test("pluralizes", () => {
    expect(`user${s(1)} user${s(2)} repositor${s(1, "y")} repositor${s(0, "y")}`).toBe(
      "user users repository repositories",
    );
  });

  test("formats bytes like lowlighter/metrics", () => {
    expect(formatBytes(436_000_000)).toBe("436 MB");
    expect(formatBytes(1_234_567)).toBe("1.23 MB");
    expect(formatBytes(12_345_678_900)).toBe("12.3 GB");
    expect(formatBytes(999)).toBe("999 bytes");
  });

  test("formats dates in en-GB with a time zone", () => {
    expect(formatDateTime(new Date("2026-12-20T07:51:30Z"), "Asia/Tokyo")).toBe(
      "20 Dec 2026, 16:51:30",
    );
  });

  test("describes the account age", () => {
    const now = new Date("2026-12-20T00:00:00Z");
    expect(registration(new Date("2018-08-01T00:00:00Z"), now)).toEqual({
      text: "8 years ago",
      cakeday: false,
    });
    expect(registration(new Date("2026-10-01T00:00:00Z"), now).text).toBe("2 months ago");
    expect(registration(new Date("2025-12-20T00:00:00Z"), now).cakeday).toBe(true);
  });
});

describe("markdown", () => {
  test("keeps code, makes headings bold and quotes italic", () => {
    expect(inlineMarkdown("# Title\n> quoted\nuse `bun` **now** [docs](https://x)")).toBe(
      "<b>Title</b>\n<i>quoted</i>\nuse <code>bun</code> now docs",
    );
  });

  test("trims code blocks", () => {
    expect(inlineMarkdown("```ts\na\nb\nc\nd\n```")).toBe(
      `<code class="language-multiline language-ts" xml:space="preserve">a\nb\n<span class="token trimmed">(2 more lines were trimmed)</span></code>`,
    );
  });

  test("escapes HTML", () => {
    expect(inlineMarkdown("<img onerror=x>")).toBe("&lt;img onerror=x&gt;");
  });
});

describe("config", () => {
  const read = (inputs: Partial<Record<InputName, string>>) => readConfig((name) => inputs[name]);

  test("applies defaults", () => {
    const config = read({ token: "t", user: "octocat" });
    expect([...config.sections]).toEqual([
      "header",
      "activity",
      "community",
      "repositories",
      "recent-activity",
      "footer",
    ]);
    expect(config.recentActivity).toMatchObject({
      days: 14,
      limit: 5,
      load: 300,
      visibility: "public",
      types: "all",
    });
    expect(config.commit.enabled).toBe(false);
    expect(config.ignoredUsers).toContain("dependabot[bot]");
  });

  test("parses lists and types", () => {
    const config = read({
      token: "t",
      user: "octocat",
      sections: "header,\nrecent-activity",
      "recent-activity-types": "push, pr",
      "recent-activity-visibility": "all",
      commit: "yes",
      "commit-repository": "octocat/octocat",
    });
    expect([...config.sections]).toEqual(["header", "recent-activity"]);
    expect(config.recentActivity.types).toEqual(new Set(["push", "pr"]));
    expect(config.commit).toMatchObject({
      enabled: true,
      token: "t",
      repository: "octocat/octocat",
    });
  });

  test("rejects invalid inputs", () => {
    expect(() => read({ user: "octocat" })).toThrow(ConfigError);
    expect(() => read({ token: "t", user: "o", sections: "header, nope" })).toThrow(
      /unknown section "nope"/,
    );
    expect(() => read({ token: "t", user: "o", timezone: "Mars/Base" })).toThrow(/time zone/);
    expect(() => read({ token: "t", user: "o", "recent-activity-days": "1.5" })).toThrow(/integer/);
    expect(() => read({ token: "t", user: "o", commit: "true" })).toThrow(/commit-repository/);
  });
});

test("withHeight replaces only the root height", () => {
  expect(withHeight(`<svg width="480" height="99999"><rect height="11"/></svg>`, 728)).toBe(
    `<svg width="480" height="728"><rect height="11"/></svg>`,
  );
});
