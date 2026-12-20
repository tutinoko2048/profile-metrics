# profile-metrics

Render your GitHub profile metrics as an SVG for your profile README: account stats, repositories and recent activity, in the look of the "classic" template of [lowlighter/metrics](https://github.com/lowlighter/metrics).

- **Fast**: no Docker image to build. The action installs Bun and renders.
- **No runtime dependencies**: Bun and the GitHub API, nothing else. Your token only goes to GitHub.
- **Up to date with the GitHub API**: recent activity reads the trimmed Events API payloads (October 2025) correctly.

## Usage

Add a workflow to your profile repository (`<you>/<you>`):

```yaml
name: Metrics
on:
  schedule: [{ cron: "0 */6 * * *" }]
  workflow_dispatch:
jobs:
  metrics:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: tutinoko2048/profile-metrics@<commit sha> # pin to a commit
        with:
          token: ${{ secrets.METRICS_TOKEN }}
          timezone: Asia/Tokyo
```

Then show the image in your `README.md`:

```md
![Metrics](./github-metrics.svg)
```

`METRICS_TOKEN` is a personal access token. A classic token with `repo` and `read:org` includes private contributions in the counts; add `read:packages` to count container packages. The image is committed with the workflow's `GITHUB_TOKEN`, so the job needs `contents: write`.

## Inputs

| Input                                  | Default                                                              | Description                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `token`                                | (required)                                                           | Token used to read your profile                                                                                         |
| `user`                                 | repository owner                                                     | Account to render                                                                                                       |
| `output`                               | `github-metrics.svg`                                                 | Path of the image                                                                                                       |
| `sections`                             | `header, activity, community, repositories, recent-activity, footer` | Sections to show                                                                                                        |
| `timezone`                             | UTC                                                                  | IANA time zone for dates                                                                                                |
| `ignored-users`                        | bots                                                                 | Users and commit emails left out of recent activity                                                                     |
| `repositories-limit`                   | `100`                                                                | How many recently updated repositories to count                                                                         |
| `repositories-forks`                   | `false`                                                              | Count forks too                                                                                                         |
| `repositories-affiliations`            | `owner`                                                              | `owner`, `collaborator`, `organization_member`                                                                          |
| `recent-activity-days`                 | `14`                                                                 | How many days back recent activity goes (`0`: no limit)                                                                 |
| `recent-activity-limit`                | `5`                                                                  | How many events to show                                                                                                 |
| `recent-activity-load`                 | `300`                                                                | How many events to read from the API (at most 300)                                                                      |
| `recent-activity-visibility`           | `public`                                                             | `public`, or `all` to show private repositories too                                                                     |
| `recent-activity-types`                | `all`                                                                | `all`, or some of `push, pr, review, comment, issue, release, ref/create, ref/delete, fork, star, wiki, member, public` |
| `recent-activity-skipped-repositories` |                                                                      | Repositories left out of recent activity                                                                                |
| `recent-activity-timestamps`           | `false`                                                              | Show when each event happened                                                                                           |
| `commit`                               | `true`                                                               | Commit the image                                                                                                        |
| `commit-token`                         | `github.token`                                                       | Token used to commit                                                                                                    |
| `commit-repository`                    | current repository                                                   | Repository the image is committed to                                                                                    |
| `commit-branch`                        | default branch                                                       | Branch the image is committed to                                                                                        |
| `commit-message`                       | `chore: update metrics [skip ci]`                                    | Commit message                                                                                                          |

Coming from lowlighter/metrics? See [docs/migrating-from-lowlighter-metrics.md](docs/migrating-from-lowlighter-metrics.md).

## Run locally

Requires pnpm. It installs Bun itself, from `devEngines` in `package.json`. Measuring the image needs Chrome, Chromium, Edge or Brave (or WebKit on macOS).

```sh
pnpm install
GITHUB_TOKEN=$(gh auth token) bun src/cli.ts --user <you> --output out/metrics.svg
```

Every input is also a flag (`--recent-activity-days 7`). `bun src/cli.ts --help` lists them.

## How it works

1. Reads your profile with the GraphQL API and your recent events with the REST API.
2. Renders the image with JSX into an SVG that embeds HTML in a `<foreignObject>`.
3. Opens it in a headless browser with [`Bun.WebView`](https://bun.com/docs/runtime/webview) to measure its height, as lowlighter/metrics did with Puppeteer.
4. Commits it through the contents API, so the workflow needs no checkout.

## Development

```sh
pnpm install
pnpm exec vp check   # format, lint and type check (Vite+)
bun test             # tests (the measure tests need a browser)
```

`bun scripts/screenshot.ts out/metrics.svg` renders an SVG to PNG, to compare images.

## License

MIT. The classic theme is derived from [lowlighter/metrics](https://github.com/lowlighter/metrics) and uses [Octicons](https://github.com/primer/octicons), both MIT; see [LICENSE](LICENSE).
