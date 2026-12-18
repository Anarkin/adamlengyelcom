import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cleanedUp, problemsOf, types } from "../scripts/commit-message.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const script = path.join(root, "app", "scripts", "commit-message.js");
const hook = path.join(root, ".githooks", "commit-msg");
const workflowFile = path.join(
  root,
  ".github",
  "workflows",
  "azure-static-web-apps-gray-mushroom-00dc68703.yml",
);

const firstLineProblem =
  "line 1: not <type>[(<scope>)][!]: <description>, of the types fix, feat, refactor, test, perf, docs, style, chore, ci, build, revert";

function isolatedGitEnv() {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.toUpperCase().startsWith("GIT_"),
    ),
  );
  return {
    ...env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
  };
}

function repoTopLevel() {
  return execFileSync("git", ["rev-parse", "--show-toplevel"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
}

function shellQuote(filePath) {
  return `'${filePath.replaceAll("\\", "/").replaceAll("'", "'\\''")}'`;
}

function bashPath() {
  if (process.platform !== "win32") {
    return "bash";
  }
  let folder = execFileSync("git", ["--exec-path"], {
    encoding: "utf8",
  }).trim();
  for (;;) {
    const candidate = path.join(folder, "usr", "bin", "bash.exe");
    if (existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(folder);
    assert.notEqual(parent, folder, "no bash beside git");
    folder = parent;
  }
}

function ciCommitStep() {
  const workflow = readFileSync(workflowFile, "utf8");
  const job =
    / {2}commit_messages_job:\r?\n([\s\S]*?)\r?\n {2}[a-z_]+:\r?\n/.exec(
      workflow,
    );
  assert.ok(job, "no commit_messages_job in workflow");
  const block = / {6}- run: \|\r?\n((?: {10}.*\r?\n?)*)/.exec(job[1]);
  assert.ok(block, "commit_messages_job step does not resolve range safely");
  return block[1].replace(/\r\n/g, "\n").replace(/^ {10}/gm, "");
}

function createTempRepo(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "adamlengyelcom-commit-msg-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const repoDir = path.join(dir, "repo");
  const hooksDir = path.join(dir, "hooks");
  mkdirSync(repoDir);
  mkdirSync(hooksDir);

  const env = isolatedGitEnv();
  const git = (...args) =>
    spawnSync(
      "git",
      ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
      { cwd: repoDir, env, encoding: "utf8" },
    );
  const gitOk = (...args) => {
    const result = git(...args);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout.trim();
  };

  gitOk("init", "-b", "master");
  gitOk("commit", "--allow-empty", "-m", "chore: start");
  const start = gitOk("rev-parse", "HEAD");

  const shim = path.join(hooksDir, "commit-msg");
  writeFileSync(shim, `#!/bin/sh\nexec ${shellQuote(hook)} "$1"\n`);
  chmodSync(shim, 0o755);
  gitOk("config", "core.hooksPath", hooksDir);

  return { dir, repoDir, env, start, git, gitOk };
}

test("accepts valid commit messages with optional scope, breaking marker, and unwrapped bullets", () => {
  for (const message of [
    "fix: a",
    "feat(view)!: a",
    "refactor(copy-chip): a",
    "perf(2d): a",
    "docs: a\n\n- b",
    "test: a\n\n- b\n- c\n",
    "test: a\r\n\r\n- b\r\n- c\r\n",
    "fix: a\n\n- #12 was closed twice\n- -1 is kept: as it was",
  ]) {
    assert.deepEqual(problemsOf(message), [], message);
  }
});

test("counts grapheme clusters up to 72 on line 1 and allows unwrapped bullets of any length", () => {
  for (const message of [
    `fix: ${"x".repeat(67)}`,
    `fix: ${"😀".repeat(67)}`,
    `fix: ${"👨‍👩‍👧".repeat(67)}`,
    `fix: ${"e\u0301".repeat(67)}`,
    `fix: a\n\n- ${"y".repeat(500)}`,
  ]) {
    assert.deepEqual(problemsOf(message), [], message);
  }
});

test("reports each line that breaks the rules of CONTRIBUTING.md", () => {
  assert.deepEqual(
    problemsOf(
      `Fix: ${"x".repeat(80)}\n- a\n\n- b\n  wrapped\n* c\n- \n\nCo-authored-by: x`,
    ),
    [
      firstLineProblem,
      "line 1: 85 characters, at most 72",
      "line 2: not blank",
      "line 3: a blank line in the body",
      "line 5: not a bullet, - <bullet> on one line",
      "line 6: not a bullet, - <bullet> on one line",
      "line 7: not a bullet, - <bullet> on one line",
      "line 8: a blank line in the body",
      "line 9: a footer or trailer",
    ],
  );
});

test("refuses disallowed types, invalid scopes, misplaced !, and bad description spacing", () => {
  for (const message of [
    "feta: a",
    "Fix: a",
    "fix(View): a",
    "fix(-x): a",
    "fix(x-): a",
    "fix(): a",
    "fix!(x): a",
    "fix:a",
    "fix:  a",
    "fix: ",
    "",
  ]) {
    assert.deepEqual(problemsOf(message), [firstLineProblem], message);
  }
});

test("refuses a first line of 73 grapheme clusters", () => {
  assert.deepEqual(problemsOf(`fix: ${"😀".repeat(68)}`), [
    "line 1: 73 characters, at most 72",
  ]);
});

test("refuses footers, trailers, and default git revert messages", () => {
  assert.deepEqual(problemsOf("fix: a\n\n- b\nSigned-off-by: x\nFixes #12"), [
    "line 4: a footer or trailer",
    "line 5: a footer or trailer",
  ]);
  assert.deepEqual(problemsOf("fix: a\n\nCo-authored-by: x"), [
    "line 3: a footer or trailer",
  ]);
  assert.deepEqual(problemsOf("fix: a\n\nBREAKING CHANGE: x"), [
    "line 3: a footer or trailer",
  ]);
  assert.deepEqual(
    problemsOf(
      'Revert "fix: a"\n\nThis reverts commit 28b9fc343cbe277cc538f6bb6b3f906922bfd17c.',
    ),
    [firstLineProblem, "line 3: not a bullet, - <bullet> on one line"],
  );
});

test("cleans up git comments, scissors, trailing blanks, CRLF, and repeated blank lines", () => {
  assert.equal(
    cleanedUp(
      "\n\nfix: a  \r\n\r\n\r\n- b \n# Please enter the commit message\n#\n# ------------------------ >8 ------------------------\r\ndiff --git a/a b/a\n",
    ),
    "fix: a\n\n- b",
  );
});

test("allows the exact types listed in CONTRIBUTING.md in order", () => {
  const contributing = readFileSync(path.join(root, "CONTRIBUTING.md"), "utf8");
  const listed = /^ {2}- Allowed types: (.+)$/m.exec(contributing)?.[1];
  assert.deepEqual(
    [...(listed ?? "").matchAll(/`([a-z]+)`/g)].map(([, type]) => type),
    types,
  );
});

test("keeps git hooks executable in the index", () => {
  const topLevel = repoTopLevel();
  for (const hookPath of [".githooks/commit-msg", ".githooks/pre-commit"]) {
    const mode = execFileSync("git", ["ls-files", "--stage", "--", hookPath], {
      cwd: topLevel,
      encoding: "utf8",
    });
    assert.match(mode, /^100755 /, `${hookPath} is not executable in index`);
  }
});

test("commit-msg hook rejects invalid commit messages and preserves HEAD", (t) => {
  const { start, git, gitOk } = createTempRepo(t);

  const result = git(
    "commit",
    "--allow-empty",
    "-m",
    "Fix: a\n\n- b\n\nCo-authored-by: x",
  );

  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /The commit message breaks the rules of CONTRIBUTING\.md:\n {2}line 1: not <type>/,
  );
  assert.match(result.stderr, /\n {2}line 4: a blank line in the body\n/);
  assert.match(result.stderr, /\n {2}line 5: a footer or trailer\n/);
  assert.match(result.stderr, /git commit -e -F \S*COMMIT_EDITMSG/);
  assert.equal(gitOk("rev-parse", "HEAD"), start);
});

test("commit-msg hook accepts valid commit messages after git cleanup", (t) => {
  const { dir, gitOk } = createTempRepo(t);
  const messageFile = path.join(dir, "message");
  writeFileSync(
    messageFile,
    "fix: a  \n\n\n- b\n# Please enter the commit message for your changes.\n#\n",
  );

  gitOk("commit", "--allow-empty", "--cleanup=strip", "-F", messageFile);

  assert.equal(gitOk("log", "-1", "--format=%B"), "fix: a\n\n- b");
});

test("--commits reports broken commits in a range and passes clean ranges", (t) => {
  const { repoDir, env, start, gitOk } = createTempRepo(t);
  gitOk("commit", "--allow-empty", "--no-verify", "-m", "fix: kept");
  gitOk("commit", "--allow-empty", "--no-verify", "-m", "broken");
  const broken = gitOk("rev-parse", "--short", "HEAD");
  gitOk("commit", "--allow-empty", "--no-verify", "-m", "feat: kept too");

  const failing = spawnSync(
    process.execPath,
    [script, "--commits", `${start}..HEAD`],
    { cwd: repoDir, env, encoding: "utf8" },
  );
  assert.equal(failing.status, 1);
  assert.equal(
    failing.stderr,
    `These commits break the rules of CONTRIBUTING.md for a commit message:\n  ${broken} broken\n    ${firstLineProblem}\n`,
  );

  const passing = spawnSync(
    process.execPath,
    [script, "--commits", `${start}..HEAD~2`],
    { cwd: repoDir, env, encoding: "utf8" },
  );
  assert.equal(passing.status, 0);
  assert.equal(passing.stderr, "");
});

test("CI commit_messages_job resolves commit ranges safely across push types", (t) => {
  const { repoDir, env, start, gitOk } = createTempRepo(t);
  const bash = bashPath();
  const step = ciCommitStep().replace(
    "app/scripts/commit-message.js",
    shellQuote(script),
  );
  const stepBaseEnv = Object.fromEntries(
    Object.entries(env).filter(([key]) => !/^path$/i.test(key)),
  );
  const stepPath = [
    ...(process.platform === "win32" ? [path.dirname(bash)] : []),
    process.env.PATH,
  ]
    .filter(Boolean)
    .join(path.delimiter);
  const runStep = (before, after) =>
    spawnSync(bash, ["-euo", "pipefail", "-c", step], {
      cwd: repoDir,
      env: {
        ...stepBaseEnv,
        PATH: stepPath,
        BEFORE: before,
        AFTER: after,
      },
      encoding: "utf8",
    });

  gitOk("commit", "--allow-empty", "--no-verify", "-m", "fix: valid commit");
  const validHead = gitOk("rev-parse", "HEAD");

  assert.equal(runStep(start, validHead).status, 0);
  assert.equal(
    runStep("0000000000000000000000000000000000000000", validHead).status,
    0,
  );
  assert.equal(
    runStep("1111111111111111111111111111111111111111", validHead).status,
    0,
  );

  gitOk("commit", "--allow-empty", "--no-verify", "-m", "broken commit");
  const brokenHead = gitOk("rev-parse", "HEAD");

  for (const before of [
    "0000000000000000000000000000000000000000",
    "",
    "1111111111111111111111111111111111111111",
  ]) {
    const result = runStep(before, brokenHead);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /broken commit/);
  }

  gitOk(
    "commit",
    "--allow-empty",
    "--no-verify",
    "-m",
    "feat: valid after broken",
  );
  const validAfterBroken = gitOk("rev-parse", "HEAD");

  const rangeCatchesEarlier = runStep(start, validAfterBroken);
  assert.equal(rangeCatchesEarlier.status, 1);
  assert.match(rangeCatchesEarlier.stderr, /broken commit/);

  assert.equal(
    runStep("0000000000000000000000000000000000000000", validAfterBroken)
      .status,
    0,
  );
  assert.equal(runStep("", validAfterBroken).status, 0);
});
