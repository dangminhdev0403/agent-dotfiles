import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import YAML from "yaml";

const [sha, file, ...jobIds] = process.argv.slice(2);
const workflow = YAML.parse(await readFile(file, "utf8"));
const cacheKey = process.env.LOCAL_CI_PREFLIGHT_CACHE_KEY ?? "";
const jobs = {};
if (jobIds.length === 0) throw new Error("Select at least one Linux CI job ID.");
for (const id of jobIds) {
  const job = workflow.jobs?.[id];
  if (!job || !/^ubuntu-/.test(job["runs-on"]) || job.environment ||
      /\bsecrets\s*(?:\.|\[)/.test(JSON.stringify(job))) {
    throw new Error(`Cannot run ${id} in local preflight. Select an Ubuntu CI job without deployment environments or workflow secrets.`);
  }
  // The runner and its test database share a Docker network. Use the service
  // alias for PostgreSQL URLs so migrations don't traverse the localhost proxy.
  if (job.services?.postgres?.ports?.some((port) => String(port) === "5432:5432")) {
    for (const key of ["DATABASE_URL", "DIRECT_URL", "MIGRATION_DATABASE_URL"]) {
      if (typeof job.env?.[key] === "string") {
        job.env[key] = job.env[key].replace(
          /^(postgres(?:ql)?:\/\/[^/@\s]*@)localhost(?=:5432\/)/,
          "$1postgres",
        );
      }
    }
  }
  // Local CI forwards localhost inside each runner to the service's container port.
  // An ephemeral Docker host port avoids collisions between separate local runs.
  for (const service of Object.values(job.services ?? {})) {
    if (service.ports) {
      service.ports = service.ports.map((port) => String(port).replace(/^(\d+):\1$/, "0:$1"));
    }
  }
  // Local CI detects caches from the repository root, which can use a different
  // package manager than this job. Keep npm's download cache in the existing
  // Linux volume and leave the job's clean, lockfile-based install intact.
  const nodeSetup = job.steps?.find((step) =>
    /^actions\/setup-node@/.test(step.uses ?? "") && step.with?.cache === "npm");
  const customNpmCache = Object.keys({ ...job.env, ...nodeSetup?.env })
    .some((key) => key.toLowerCase() === "npm_config_cache");
  if (/^[a-f0-9]{64}$/.test(cacheKey) && nodeSetup && !nodeSetup.id && !customNpmCache) {
    delete nodeSetup.with.cache;
    delete nodeSetup.with["cache-dependency-path"];
    job.env = {
      NPM_CONFIG_CACHE: `/opt/hostedtoolcache/.npm-cache/${cacheKey}`,
      NPM_CONFIG_PREFER_OFFLINE: "true",
      ...job.env,
    };
    console.log(`Local CI job ${id}: using persistent npm download cache.`);
  }
  const frontendPath = "frontends/front-end-vietsage";
  if (job.defaults?.run?.["working-directory"] === frontendPath) {
    const lint = job.steps?.find((step) => step.run === "pnpm run lint");
    const manifest = JSON.parse(await readFile(`${frontendPath}/package.json`, "utf8"));
    if (lint && manifest.scripts?.lint === "eslint") {
      // Keep all rules and use two threads on ESLint versions that support it.
      lint.run = [
        "if pnpm exec eslint --help | grep -- --concurrency >/dev/null; then",
        "  pnpm run lint --concurrency 2",
        "else",
        "  pnpm run lint",
        "fi",
      ].join("\n");
    }
  }
  jobs[id] = job;
}
for (const [id, job] of Object.entries(jobs)) {
  const dependencies = typeof job.needs === "string" ? [job.needs] : job.needs ?? [];
  if (dependencies.some((dependency) => !Object.hasOwn(jobs, dependency))) {
    throw new Error(`Include the required dependencies for ${id}: ${dependencies.join(", ")}.`);
  }
}

const plan = `.github/workflows/.local-ci-preflight-${randomUUID()}.yml`;
await writeFile(plan, YAML.stringify({ ...workflow, jobs }), { flag: "wx" });
console.log(`Local CI ${sha.slice(0, 12)} — ${jobIds.join(", ")}`);
const runner = spawn("/opt/local-ci/node_modules/.bin/local-ci",
  ["run", sha, "--workflow", plan, "--jobs", "2", "--quiet", "--json"],
  { stdio: ["ignore", "pipe", "inherit"] });
const proved = new Set();
let status;
const output = createInterface({ input: runner.stdout });
output.on("line", (line) => {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    console.log(line);
    return;
  }
  if (event.event === "run.finish") status = event.status;
  if (event.event === "step.finish" && event.status === "failed") {
    console.error(`Local CI failed step ${event.job}: ${event.step}`);
  }
  if (event.event === "job.finish") {
    console.log(`Local CI job ${event.job}: ${event.status}`);
    if (event.status === "passed") proved.add(event.job);
  }
});
const code = await new Promise((resolve, reject) => {
  runner.once("error", reject);
  runner.once("close", resolve);
});
await unlink(plan);
if (code !== 0 || status !== "passed" || proved.size !== jobIds.length) {
  console.error("Local CI did not verify all selected jobs.");
  process.exitCode = 1;
}
