import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const image = "local-ci-preflight:0.18.1";
const runnerImage = "local-ci-preflight-runner:0.18.1";
const passLifetimeMs = 2 * 60 * 60 * 1000;
const bareSha = /^[a-f0-9]{40}$/;
const args = process.argv.slice(2);
const prePush = args.includes("--pre-push");
const fresh = args.includes("--fresh");
const [workflow, ...jobs] = args.filter((arg) => arg !== "--pre-push" && arg !== "--fresh");
if (!/^\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml$/.test(workflow ?? "") ||
    jobs.length === 0 || new Set(jobs).size !== jobs.length ||
    jobs.some((id) => !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id))) {
  console.error("Usage: local-ci-preflight [--fresh] .github/workflows/ci.yml <job-id> [job-id...]");
  process.exit(2);
}

function run(file, args, capture = false) {
  const result = spawnSync(file, args, { encoding: "utf8", stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${file} ${args[0]} exited with status ${result.status ?? result.signal}`);
  return capture ? result.stdout.trim() : "";
}

function recentPass(file) {
  try {
    const passedAt = JSON.parse(readFileSync(file, "utf8")).passedAt;
    const age = Date.now() - passedAt;
    return Number.isFinite(passedAt) && age >= 0 && age < passLifetimeMs;
  } catch {
    return false;
  }
}

let scratch;
try {
  const selected = prePush ? new Set() : new Set([run("git", ["rev-parse", "HEAD"], true)]);
  if (prePush) {
    for (const line of readFileSync(0, "utf8").trim().split(/\r?\n/)) {
      const [, sha, remote] = line.trim().split(/\s+/);
      if (remote?.startsWith("refs/heads/") && bareSha.test(sha) && !/^0+$/.test(sha)) selected.add(sha);
    }
  }
  if (selected.size === 0) process.exit(0);
  const root = run("git", ["rev-parse", "--show-toplevel"], true);
  const gitCommonDir = run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], true);
  const gitVars = run("git", ["rev-parse", "--local-env-vars"], true).split(/\r?\n/);
  for (const name of gitVars) delete process.env[name];
  const origin = spawnSync("git", ["remote", "get-url", "origin"], { encoding: "utf8" }).stdout?.trim();
  const receipts = fileURLToPath(new URL("passes", import.meta.url));
  mkdirSync(receipts, { recursive: true });
  const imageIds = run("docker", ["image", "inspect", "--format", "{{.Id}}", image, runnerImage], true);
  const pending = new Map();
  for (const sha of selected) {
    const key = createHash("sha256").update(JSON.stringify([
      1, gitCommonDir, origin, sha, workflow, [...jobs].sort(), imageIds,
    ])).digest("hex");
    const receipt = path.join(receipts, `${key}.json`);
    if (!fresh && recentPass(receipt)) {
      console.log(`Local CI: reusing recent PASS for ${sha.slice(0, 12)} (${jobs.join(", ")}).`);
    } else {
      rmSync(receipt, { force: true });
      pending.set(sha, receipt);
    }
  }
  if (pending.size === 0) process.exit(0);
  if (run("docker", ["info", "--format", "{{.OSType}}"], true) !== "linux") {
    throw new Error("Start Docker Desktop with Linux containers.");
  }
  scratch = mkdtempSync(path.join(tmpdir(), "local-ci-preflight-"));
  const checkout = path.join(scratch, "repo");
  const hooks = path.join(scratch, "empty-hooks");
  const logs = fileURLToPath(new URL("logs", import.meta.url));
  mkdirSync(logs, { recursive: true });
  const stateVolume = run("docker", ["volume", "create", "local-ci-preflight-state"], true);
  const state = run("docker", ["volume", "inspect", "--format", "{{.Mountpoint}}", stateVolume], true);
  mkdirSync(hooks);
  run("git", ["-c", `core.hooksPath=${hooks}`, "clone", "--quiet", "--local", "--no-checkout", "--", root, checkout]);
  const repository = origin?.match(/^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1];
  const cacheKey = repository ? createHash("sha256").update(repository.toLowerCase()).digest("hex") : "";
  if (repository) run("git", ["-C", checkout, "remote", "set-url", "origin", `https://github.com/${repository}.git`]);
  for (const [sha, receipt] of pending) {
    run("git", ["-C", checkout, "-c", `core.hooksPath=${hooks}`, "-c", "core.autocrlf=false", "checkout", "--quiet", "--detach", sha]);
    if (!existsSync(path.join(checkout, workflow))) throw new Error(`No ${workflow} at ${sha}.`);
    for (const env of [".env.local-ci", ".env.agent-ci"]) {
      if (existsSync(path.join(checkout, env))) throw new Error(`Remove ${env} from the committed preflight snapshot.`);
    }
    const controller = `local-ci-controller-${randomUUID().slice(0, 12)}`;
    const runLogs = path.join(logs, controller);
    try {
      run("docker", [
        "run", "--init", "--network", "host", "--name", controller, "--hostname", controller,
        "--label", "app=local-ci-preflight-controller",
        "--mount", "type=bind,source=/var/run/docker.sock,target=/var/run/docker.sock",
        "--mount", `type=bind,source=${checkout},target=/repo`,
        "--mount", `type=bind,source=${state},target=/local-ci-state`,
        "--env", "LOCAL_CI_WORKING_DIR=/local-ci-state",
        "--env", "DTU_CACHE_DIR=/local-ci-state/cache/dtu",
        "--env", "XDG_STATE_HOME=/local-ci-logs",
        "--env", `LOCAL_CI_RUNNER_IMAGE=${runnerImage}`,
        "--env", `LOCAL_CI_PREFLIGHT_CACHE_KEY=${cacheKey}`,
        "--workdir", "/repo", image, sha, workflow, ...jobs,
      ]);
    } finally {
      // Keep synchronous log writes on Docker's Linux filesystem, then export in bulk.
      const copy = spawnSync("docker", ["cp", `${controller}:/local-ci-logs`, runLogs], { stdio: "inherit" });
      if (copy.status === 0) {
        console.log(`Local CI logs: ${runLogs}`);
        const remove = spawnSync("docker", ["rm", controller], { stdio: "ignore" });
        if (remove.status !== 0) console.error(`Could not remove Local CI controller ${controller}.`);
      } else {
        console.error(`Local CI log export failed. Check controller ${controller} for its logs.`);
      }
    }
    if (run("docker", ["image", "inspect", "--format", "{{.Id}}", image, runnerImage], true) !== imageIds) {
      throw new Error("The Local CI images changed during validation. Run the check again.");
    }
    const temporary = `${receipt}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, JSON.stringify({ passedAt: Date.now() }), { flag: "wx" });
      renameSync(temporary, receipt);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
} catch (error) {
  console.error(`Local CI preflight blocked: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (scratch) rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
