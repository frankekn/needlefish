import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the published CLI has no runtime dependencies", () => {
  const manifest = JSON.parse(readFileSync("package.json", "utf8"));
  for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
    assert.deepEqual(manifest[field] ?? {}, {},
      `Node built-ins come first; adding to ${field} means changing this test on purpose`);
  }
});

test("every test file is one that scripts/test.mjs runs", () => {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\n");
  const unrun = files.filter((file) => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)
    && !/^(?:src|eval|scripts)\/.*\.test\.(?:ts|mjs)$/.test(file));
  assert.deepEqual(unrun, [], "scripts/test.mjs only discovers *.test.ts and *.test.mjs under src, eval, and scripts");
});
