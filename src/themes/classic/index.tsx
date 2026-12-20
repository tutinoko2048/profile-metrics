/** @jsxImportSource #jsx */
// The pragma keeps this file on the own JSX runtime when Bun runs from another directory,
// where it does not read this project's tsconfig.json (as in a workflow that uses the action).
import type { Config } from "../../config.ts";
import type { ActivityEvent } from "../../data/activity.ts";
import type { Profile } from "../../data/profile.ts";
import { formatBytes, formatDateTime, registration, s } from "../../render/format.ts";
import { type Child, type Markup, raw } from "../../render/jsx-runtime.ts";
import { inlineMarkdown } from "../../render/markdown.ts";
import { type IconName, icons } from "./icons.ts";
import css from "./style.css" with { type: "text" };

/** The stylesheet with its whitespace collapsed; the license comment is kept. */
const STYLE = css
  .replace(/\s*\n\s*/g, " ")
  .replace(/\s*([{}:;,>])\s*/g, "$1")
  .trim();

export interface ClassicInput {
  config: Pick<Config, "sections" | "timezone" | "recentActivity">;
  profile: Profile;
  /** Recent activity, or the error that prevented loading it. */
  activity: ActivityEvent[] | Error | null;
  now: Date;
  version: string;
}

/** Width of the image; the height is measured afterwards. */
export const WIDTH = 480;
/** Placeholder height, replaced once the content has been measured. */
export const UNMEASURED_HEIGHT = 99999;

export function classic(input: ClassicInput): Markup {
  const { sections } = input.config;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={WIDTH} height={UNMEASURED_HEIGHT}>
      <style>{raw(STYLE)}</style>
      <foreignObject x="0" y="0" width="100%" height="100%">
        <div xmlns="http://www.w3.org/1999/xhtml" class="items-wrapper">
          {sections.has("header") && <Header profile={input.profile} now={input.now} />}
          {(sections.has("activity") || sections.has("community")) && (
            <ActivityAndCommunity
              profile={input.profile}
              activity={sections.has("activity")}
              community={sections.has("community")}
            />
          )}
          {sections.has("repositories") && <Repositories profile={input.profile} />}
          {sections.has("recent-activity") && <RecentActivity input={input} />}
          {sections.has("footer") && <Footer input={input} />}
        </div>
        <div xmlns="http://www.w3.org/1999/xhtml" id="metrics-end"></div>
      </foreignObject>
    </svg>
  );
}

function Icon({ name }: { name: IconName }): Markup {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
      {raw(icons[name])}
    </svg>
  );
}

function Field({
  icon,
  class: className,
  children,
}: {
  icon: IconName;
  class?: string;
  children?: Child;
}): Markup {
  return (
    <div class={className ? `field ${className}` : "field"}>
      <Icon name={icon} />
      {children}
    </div>
  );
}

function Header({ profile, now }: { profile: Profile; now: Date }): Markup {
  const joined = registration(profile.createdAt, now);
  const calendarWidth = profile.calendar.length * 15;
  return (
    <section>
      <h1 class="field">
        <img class="avatar" src={profile.avatar} width="20" height="20" />
        <span>{profile.name || profile.login}</span>
      </h1>
      <div class="row">
        <section>
          <Field
            icon={joined.cakeday ? "cake" : "clock"}
            class={joined.cakeday ? "cakeday" : undefined}
          >
            Joined GitHub {joined.text}
          </Field>
          <Field icon="people">
            Followed by {profile.followers} user{s(profile.followers)}
          </Field>
        </section>
        <section>
          <div class="field calendar">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox={`0 0 ${calendarWidth} 11`}
              width={calendarWidth}
              height="16"
            >
              <g>
                {profile.calendar.map((color, x) => (
                  <rect
                    class="day"
                    x={x * 15}
                    y="0"
                    width="11"
                    height="11"
                    fill={color}
                    rx="2"
                    ry="2"
                  />
                ))}
              </g>
            </svg>
          </div>
          <Field icon="repoPush">
            Contributed to {profile.contributedTo} repositor{s(profile.contributedTo, "y")}
          </Field>
        </section>
      </div>
    </section>
  );
}

function ActivityAndCommunity({
  profile,
  activity,
  community,
}: {
  profile: Profile;
  activity: boolean;
  community: boolean;
}): Markup {
  return (
    <section>
      <div class="row">
        {activity && (
          <section>
            <h2 class="field">
              <Icon name="pulse" />
              Activity
            </h2>
            <Field icon="commit">
              {profile.commits} Commit{s(profile.commits)}
            </Field>
            <Field icon="review">
              {profile.reviews} Pull request{s(profile.reviews)} reviewed
            </Field>
            <Field icon="pullRequest">
              {profile.pullRequests} Pull request{s(profile.pullRequests)} opened
            </Field>
            <Field icon="issueOpened">
              {profile.issues} Issue{s(profile.issues)} opened
            </Field>
            <Field icon="comment">
              {profile.issueComments} issue comment{s(profile.issueComments)}
            </Field>
          </section>
        )}
        {community && (
          <section>
            <h2 class="field">
              <Icon name="community" />
              Community stats
            </h2>
            <Field icon="organization">
              Member of {profile.organizations} organization{s(profile.organizations)}
            </Field>
            <Field icon="people">
              {/* lowlighter/metrics pluralizes this with the follower count */}
              Following {profile.following} user{s(profile.followers)}
            </Field>
            <Field icon="heart">
              Sponsoring {profile.sponsoring} repositor{s(profile.sponsoring, "y")}
            </Field>
            <Field icon="star">
              Starred {profile.starred} repositor{s(profile.starred, "y")}
            </Field>
            <Field icon="eye">
              Watching {profile.watching} repositor{s(profile.watching, "y")}
            </Field>
          </section>
        )}
      </div>
    </section>
  );
}

function Repositories({ profile }: { profile: Profile }): Markup {
  const { repositories } = profile;
  const license = repositories.favoriteLicense;
  const licenseName = license
    ? license.spdxId === "NOASSERTION"
      ? license.name
      : (license.nickname ?? license.spdxId ?? license.name)
    : null;
  return (
    <section>
      <div class="row">
        <section>
          <h2 class="field">
            <Icon name="repo" />
            {repositories.total} Repositor{s(repositories.total, "y")}{" "}
            {repositories.forked
              ? `(including ${repositories.forked} fork${s(repositories.forked)})`
              : ""}
          </h2>
          <div class="row">
            <section>
              <Field icon="law">
                {licenseName ? `Prefers ${licenseName} license` : "No license preference"}
              </Field>
              <Field icon="tag">
                {repositories.releases} Release{s(repositories.releases)}
              </Field>
              <Field icon="package">
                {profile.packages} Package{s(profile.packages)}
              </Field>
              <Field icon="database">{formatBytes(repositories.diskUsage)} used</Field>
            </section>
            <section>
              <Field icon="heart">
                {profile.sponsors} Sponsor{s(profile.sponsors)}
              </Field>
              <Field icon="star">
                {repositories.stargazers} Stargazer{s(repositories.stargazers)}
              </Field>
              <Field icon="fork">
                {repositories.forks} Forker{s(repositories.forks)}
              </Field>
              <Field icon="eye">
                {repositories.watchers} Watcher{s(repositories.watchers)}
              </Field>
            </section>
          </div>
        </section>
      </div>
    </section>
  );
}

function RecentActivity({ input }: { input: ClassicInput }): Markup {
  const { activity } = input;
  let body: Child;
  if (activity instanceof Error) {
    body = (
      <Field icon="error" class="error">
        {activity.message}
      </Field>
    );
  } else if (!activity?.length) {
    body = <Field icon="commentEmpty">No recent activity</Field>;
  } else {
    body = activity.map((event) => (
      <div class="row fill-width">
        <section class="activity">
          <ActivityEntry event={event} login={input.profile.login} />
          {input.config.recentActivity.timestamps && (
            <div class="timestamp">{formatDateTime(event.timestamp, input.config.timezone)}</div>
          )}
        </section>
      </div>
    ));
  }
  return (
    <section>
      <h2 class="field">
        <Icon name="recentActivity" />
        Recent activity
      </h2>
      <div class="row">
        <section>{body}</section>
      </div>
    </section>
  );
}

function Repo({ name }: { name: string }): Markup {
  return <span class="repo">{name}</span>;
}

function Issue({ number, title }: { number: number | string; title: string }): Markup {
  return (
    <span class="issue">
      #{number} {title}
    </span>
  );
}

function ActivityEntry({ event, login }: { event: ActivityEvent; login: string }): Markup {
  const by = (user: string) => (user !== login ? `by ${user}` : "");
  switch (event.type) {
    case "ref/create":
    case "ref/delete": {
      const icon: IconName =
        event.ref.type === "repository" ? "repo" : event.ref.type === "branch" ? "branch" : "tag";
      return (
        <Field icon={icon}>
          <div class="content">
            {event.type === "ref/create" ? "Created new" : "Deleted"} {event.ref.type}{" "}
            {event.ref.type !== "repository" && (
              <>
                <span class="code">{event.ref.name}</span> in{" "}
              </>
            )}
            <Repo name={event.repo} />
          </div>
        </Field>
      );
    }
    case "comment":
      return (
        <>
          <Field icon={event.on === "pr" ? "commentCode" : "comment"}>
            <div class="content">
              Commented on <Issue number={event.number} title={event.title} />
            </div>
          </Field>
          <div class="details">
            <div>
              {event.on === "commit" ? "committed" : "opened"} by {event.user} in{" "}
              <Repo name={event.repo} />
            </div>
            <div class="comment">{raw(inlineMarkdown(event.body))}</div>
          </div>
        </>
      );
    case "wiki":
      return (
        <>
          <Field icon="book">
            <div class="content">
              Updated {event.pages.length} wiki page{s(event.pages.length)} in{" "}
              <Repo name={event.repo} />
            </div>
          </Field>
          <div class="details">
            {event.pages.map((page) => (
              <div class="page">{page}</div>
            ))}
          </div>
        </>
      );
    case "pr":
      return (
        <>
          <Field icon="pullRequest">
            <div class="content">
              {event.action === "opened"
                ? "Opened"
                : event.action === "merged"
                  ? "Merged"
                  : "Closed"}{" "}
              <Issue number={event.number} title={event.title} />
            </div>
          </Field>
          <div class="details">
            <div>
              {event.user !== login ? `opened by ${event.user}` : ""} in <Repo name={event.repo} />
            </div>
            <div>
              {event.files.changed} file{s(event.files.changed)} changed{" "}
              <span class="code">
                ++{event.lines.added} --{event.lines.deleted}
              </span>
            </div>
          </div>
        </>
      );
    case "issue": {
      const icon: IconName =
        event.action === "opened"
          ? "issueOpened"
          : event.action === "closed"
            ? "issueClosed"
            : "issueReopened";
      return (
        <>
          <Field icon={icon}>
            <div class="content">
              {event.action === "opened"
                ? "Opened"
                : event.action === "reopened"
                  ? "Reopened"
                  : "Closed"}{" "}
              <Issue number={event.number} title={event.title} />
            </div>
          </Field>
          <div class="details">
            <div>
              opened {by(event.user)} in <Repo name={event.repo} />
            </div>
          </div>
        </>
      );
    }
    case "fork":
      return (
        <Field icon="fork">
          <div class="content">
            Forked <Repo name={event.repo} /> to <Repo name={event.forked} />
          </div>
        </Field>
      );
    case "public":
      return (
        <Field icon="repo">
          <div class="content">
            Made <Repo name={event.repo} /> public
          </div>
        </Field>
      );
    case "review":
      return (
        <>
          <Field icon="review">
            <div class="content">
              Reviewed <Issue number={event.number} title={event.title} />
            </div>
          </Field>
          <div class="details">
            <div>
              opened {by(event.user)} in <Repo name={event.repo} />
            </div>
          </div>
        </>
      );
    case "push":
      return (
        <>
          <Field icon="commit">
            <div class="content">
              Pushed {event.size} commit{s(event.size)} in <Repo name={event.repo} />
            </div>
          </Field>
          <div class="details">
            {event.branch && (
              <div>
                on branch <span class="code">{event.branch}</span>
              </div>
            )}
            {event.commits.map((commit) => (
              <div class="commit">
                <div class="sha">#{commit.sha}</div>
                <div class="message">{commit.message}</div>
              </div>
            ))}
          </div>
        </>
      );
    case "release":
      return (
        <Field icon="package">
          <div class="content">
            {event.draft ? "Drafted release" : event.prerelease ? "Pre-released" : "Released"}{" "}
            <span class="bold">{event.name}</span> of <Repo name={event.repo} />
          </div>
        </Field>
      );
    case "star":
      return (
        <Field icon="star">
          <div class="content">
            Starred <Repo name={event.repo} />
          </div>
        </Field>
      );
    case "member":
      return (
        <Field icon="personAdd">
          <div class="content">
            Added {event.user} as collaborator in <Repo name={event.repo} />
          </div>
        </Field>
      );
  }
}

function Footer({ input }: { input: ClassicInput }): Markup {
  const { timezone } = input.config;
  return (
    <footer>
      <span>
        These metrics {input.profile.includesPrivate ? "include" : "do not include all"} private
        contributions
      </span>
      <span>
        Last updated {formatDateTime(input.now, timezone)}
        {timezone ? ` (timezone ${timezone})` : ""} with tutinoko2048/profile-metrics@
        {input.version}
      </span>
    </footer>
  );
}
