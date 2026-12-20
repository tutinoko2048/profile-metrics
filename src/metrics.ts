import type { Config } from "./config.ts";
import { type ActivityEvent, fetchActivity } from "./data/activity.ts";
import { fetchProfile } from "./data/profile.ts";
import type { GitHubClient } from "./github/client.ts";
import { measureHeight, withHeight } from "./render/measure.ts";
import { classic } from "./themes/classic/index.tsx";
import pkg from "../package.json" with { type: "json" };

export const VERSION: string = pkg.version;

export interface RenderOptions {
  now?: Date;
  /** Replaces the browser measurement, for tests. */
  measure?: (svg: string) => Promise<number>;
}

/** Fetches the data and renders the image. */
export async function generate(
  github: GitHubClient,
  config: Config,
  options: RenderOptions = {},
): Promise<string> {
  const now = options.now ?? new Date();
  const [profile, activity] = await Promise.all([
    fetchProfile(github, config, now),
    config.sections.has("recent-activity")
      ? fetchActivity(github, config, now).catch((error: unknown): Error => {
          console.warn(
            `recent activity: ${error instanceof Error ? error.message : String(error)}`,
          );
          return new Error("Unexpected error");
        })
      : Promise.resolve<ActivityEvent[] | null>(null),
  ]);

  const svg = String(classic({ config, profile, activity, now, version: VERSION }));
  const height = await (options.measure ?? measureHeight)(svg);
  return withHeight(svg, height);
}
