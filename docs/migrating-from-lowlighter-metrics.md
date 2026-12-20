# Migrating from lowlighter/metrics

This guide is written for coding agents (and people) moving a workflow from
`lowlighter/metrics` (or a fork of it) to `tutinoko2048/profile-metrics`.

## Scope check first

profile-metrics renders the **classic** template for **user** accounts, with the base
sections and the `activity` plugin only. Before editing, read the existing workflow and
check every input against the table below.

- If the workflow uses an input marked "not supported", tell the user which output it
  drives and that it will disappear, and ask before migrating.
- Organization accounts, other templates (`repository`, `terminal`, `markdown`, ...),
  other plugins (`languages`, `isocalendar`, `habits`, ...) and other output formats
  (PNG, JSON, Markdown) are not supported.

## Steps

1. Replace the action, pinned to a commit:
   `uses: lowlighter/metrics@<ref>` → `uses: tutinoko2048/profile-metrics@<commit sha>`.
2. Rename the inputs with the table below. Drop inputs that are left at their default.
3. Keep `permissions: contents: write` on the job. The image is committed through the
   contents API with `commit-token` (default `github.token`), so no checkout is needed.
4. Keep the same `output` (lowlighter's `filename`, default `github-metrics.svg`) so the
   README image link keeps working.
5. Run the workflow once (`workflow_dispatch`) and open the committed SVG.

## Input mapping

| lowlighter/metrics                                                                                                                                                                                                                   | profile-metrics                        | Notes                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `token`                                                                                                                                                                                                                              | `token`                                | Same scopes.                                                                                                                                        |
| `user`                                                                                                                                                                                                                               | `user`                                 |                                                                                                                                                     |
| `template: classic`                                                                                                                                                                                                                  | (remove)                               | Only classic exists. Other templates: not supported.                                                                                                |
| `base`                                                                                                                                                                                                                               | `sections`                             | `header`, `activity`, `community`, `repositories` keep their names. `metadata` becomes `footer`.                                                    |
| `plugin_activity: yes`                                                                                                                                                                                                               | add `recent-activity` to `sections`    | `sections` also sets the order.                                                                                                                     |
| `plugin_activity_days`                                                                                                                                                                                                               | `recent-activity-days`                 |                                                                                                                                                     |
| `plugin_activity_limit`                                                                                                                                                                                                              | `recent-activity-limit`                |                                                                                                                                                     |
| `plugin_activity_load`                                                                                                                                                                                                               | `recent-activity-load`                 |                                                                                                                                                     |
| `plugin_activity_visibility`                                                                                                                                                                                                         | `recent-activity-visibility`           | **Default changed**: lowlighter used `all`, here it is `public`. Set `all` explicitly to keep private repositories.                                 |
| `plugin_activity_filter`                                                                                                                                                                                                             | `recent-activity-types`                | Same values (`all`, `push`, `pr`, `review`, `comment`, `issue`, `release`, `ref/create`, `ref/delete`, `fork`, `star`, `wiki`, `member`, `public`). |
| `plugin_activity_timestamps`                                                                                                                                                                                                         | `recent-activity-timestamps`           |                                                                                                                                                     |
| `plugin_activity_skipped`, `repositories_skipped`                                                                                                                                                                                    | `recent-activity-skipped-repositories` | Only recent activity uses it.                                                                                                                       |
| `plugin_activity_ignored`, `users_ignored`                                                                                                                                                                                           | `ignored-users`                        | Merge both lists. The default list of bots is the same.                                                                                             |
| `config_timezone`                                                                                                                                                                                                                    | `timezone`                             |                                                                                                                                                     |
| `repositories`                                                                                                                                                                                                                       | `repositories-limit`                   |                                                                                                                                                     |
| `repositories_forks`                                                                                                                                                                                                                 | `repositories-forks`                   |                                                                                                                                                     |
| `repositories_affiliations`                                                                                                                                                                                                          | `repositories-affiliations`            |                                                                                                                                                     |
| `filename`                                                                                                                                                                                                                           | `output`                               |                                                                                                                                                     |
| `output_action: commit`                                                                                                                                                                                                              | `commit: true`                         | The default.                                                                                                                                        |
| `output_action: none`                                                                                                                                                                                                                | `commit: false`                        |                                                                                                                                                     |
| `committer_token`                                                                                                                                                                                                                    | `commit-token`                         |                                                                                                                                                     |
| `committer_branch`                                                                                                                                                                                                                   | `commit-branch`                        |                                                                                                                                                     |
| `committer_message`                                                                                                                                                                                                                  | `commit-message`                       |                                                                                                                                                     |
| `config_display`, `config_padding`, `config_animations`, `config_base64`                                                                                                                                                             | not supported                          | The image is 480 px wide with lowlighter's default padding.                                                                                         |
| `base_indepth`, `base_hireable`, `commits_authoring`                                                                                                                                                                                 | not supported                          |                                                                                                                                                     |
| `output_action: pull-request*`, `gist`, `markdown*`, `config_output`                                                                                                                                                                 | not supported                          |                                                                                                                                                     |
| `debug*`, `use_prebuilt_image`, `retries*`, `setup_community_templates`, `extras_*`, `delay`, `quota_required_*`, `notice_releases`, `clean_workflows`, `dryrun`, `experimental_features`, `use_mocked_data`, `plugins_errors_fatal` | (remove)                               | No equivalent is needed.                                                                                                                            |
| `plugin_*` of any other plugin                                                                                                                                                                                                       | not supported                          |                                                                                                                                                     |

## Example

Before:

```yaml
- uses: lowlighter/metrics@latest
  with:
    token: ${{ secrets.METRICS_TOKEN }}
    user: octocat
    template: classic
    base: header, activity, community, repositories, metadata
    config_timezone: Asia/Tokyo
    plugin_activity: yes
    plugin_activity_days: 14
    plugin_activity_filter: all
    plugin_activity_limit: 5
    plugin_activity_load: 300
    plugin_activity_visibility: all
```

After:

```yaml
- uses: tutinoko2048/profile-metrics@<commit sha>
  with:
    token: ${{ secrets.METRICS_TOKEN }}
    user: octocat
    sections: header, activity, community, repositories, recent-activity, footer
    timezone: Asia/Tokyo
    recent-activity-visibility: all
```

(`recent-activity-days: 14`, `-limit: 5`, `-load: 300` and `-types: all` are the defaults.)

## Differences to expect in the image

- Repository totals (stargazers, forks, watchers, releases, favorite license) are read
  correctly. Recent lowlighter runs could show 0 there.
- Recent activity is sorted by date and restores what the trimmed Events API payloads
  (October 2025) no longer include: pushed commits and pull request titles, authors and
  line counts.
- The footer names profile-metrics instead of lowlighter/metrics.
