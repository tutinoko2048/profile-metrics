/**
 * action.yml installs pnpm and Bun itself, since it runs in the user's repository.
 * Checks that those versions match the ones pinned in pnpm-lock.yaml.
 */
const action = await Bun.file(new URL("../action.yml", import.meta.url)).text();
const lockfile = await Bun.file(new URL("../pnpm-lock.yaml", import.meta.url)).text();

const pinned = {
  bun: /^\s+bun:\n\s+specifier: runtime:.*\n\s+version: runtime:(\S+)/m.exec(lockfile)?.[1],
  pnpm: /packageManagerDependencies:\n\s+pnpm:\n\s+specifier: .*\n\s+version: (\S+)/m.exec(
    lockfile,
  )?.[1],
};
const used = {
  bun: /runtime: bun@(\S+)/.exec(action)?.[1],
  pnpm: /^\s+version: (\S+)/m.exec(action)?.[1],
};

let ok = true;
for (const name of ["bun", "pnpm"] as const) {
  if (!pinned[name] || pinned[name] !== used[name]) {
    console.error(`${name}: action.yml uses ${used[name]}, pnpm-lock.yaml pins ${pinned[name]}`);
    ok = false;
  }
}
if (ok) console.log(`action.yml matches pnpm-lock.yaml (bun ${pinned.bun}, pnpm ${pinned.pnpm})`);
process.exitCode = ok ? 0 : 1;
