import assert from "node:assert/strict";
import { test } from "node:test";
import { loadRoundFixture, loadRoundFixtures } from "./round-fixture";

test("every delta-round fixture reaches a delta round through the state marker and scope decision, and its delta is exactly the files it changes at head", async () => {
	const specs = await loadRoundFixtures(null);
	assert.ok(specs.some((spec) => spec.holdout) && specs.some((spec) => !spec.holdout), "positive control: fixtures and holdouts load");
	for (const spec of specs) {
		const loaded = loadRoundFixture(spec);
		try {
			assert.equal(loaded.round.priors.length, spec.round.previousFindings.length, spec.id);
			assert.deepEqual(
				loaded.round.delta.changedFiles.map((file) => file.path).sort(),
				Object.keys(spec.headFiles).sort(),
				spec.id,
			);
			const prFiles = new Set(loaded.bundle.changedFiles.map((file) => file.path));
			assert.ok(Object.keys(spec.round.prevFiles).every((file) => prFiles.has(file)), `${spec.id}: earlier PR files stay in the PR`);
		} finally {
			loaded.cleanup();
		}
	}
});
