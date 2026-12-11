import assert from "node:assert/strict";
import test from "node:test";
import { loadPrompt } from "./prompts.js";

for (const name of ["review.md", "deep.md", "critic.md", "verify.md"] as const) {
  test(`${name} supplies the confidence admission contract`, () => {
    const prompt = loadPrompt(name);
    assert.match(prompt, /P0\/P1\/P2.*0\.70/);
    assert.match(prompt, /Do not inflate confidence/);
    assert.match(prompt, /residual_risks/);
    assert.doesNotMatch(prompt, /"confidence": 0\.0/);
    assert.doesNotMatch(prompt, /\{\{FINDING_CONTRACT\}\}/);
  });
}

// Product contract, not wording preference: a target repo is reviewed against its
// own bundled AGENTS.md only, and runners inspect without editing.
for (const name of ["review.md", "deep.md", "explain.md", "verify.md"] as const) {
  test(`${name} names the bundled AGENTS.md as the only review policy`, () => {
    assert.match(loadPrompt(name), /ONLY review policy/);
  });
}

for (const name of ["review.md", "deep.md", "map.md", "explain.md", "verify.md"] as const) {
  test(`${name} limits the runner to read-only inspection`, () => {
    assert.match(loadPrompt(name), /read-only (?:inspection|commands)/);
  });
}

// Core extracts one fenced block; a prompt that asks for anything else breaks parsing.
// The fence is built, not written: a reviewer that quotes a literal fence from
// this file inside its JSON answer ends its own fenced block early.
const jsonFence = `${"`".repeat(3)}json`;
for (const name of ["review.md", "deep.md", "map.md", "critic.md", "verify.md"] as const) {
  test(`${name} asks for exactly one fenced JSON block`, () => {
    assert.ok(loadPrompt(name).includes(`Return ONLY a single ${jsonFence} block`));
  });
}
