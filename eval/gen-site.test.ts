import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import type { DrawResult, FixtureKind, Report } from "./shared/types";
import { scorerHash } from "./shared/scorer-hash";
import { displayedMetrics, operationalFailures, tierRecall } from "./shared/publication";
import {
  balancedReviewAccuracy,
  fixtureClassifications,
  renderSite,
  statisticalRanks,
  validateExcludedReportFiles,
  validateManifest,
  validateStoredScore,
  type Lane,
  type LaneConfig,
  type LeaderboardManifest,
  tierOneInterimGate,
  usableSpecificity,
} from "./gen-site";

const report = {
  ...(JSON.parse(
    readFileSync("eval/results/weekly/2026-08-23.json", "utf8"),
  ) as Report & { fixtureKinds: Readonly<Record<string, FixtureKind>> }),
  scorerHash: scorerHash(),
  gateClass: "R" as const,
  provider: "Test provider",
  route: "Test subscription",
  runnerVersion: "test-runner 1.0.0",
  invocation: "node --import tsx eval/run.ts --runner codex",
  runnerEnvironment: '[["NEEDLEFISH_EPHEMERAL_HOME","1"],["NEEDLEFISH_EVAL_TRACE","1"]]',
  privateEnvironment: false,
  reproductionCommand: "node --import tsx eval/run.ts --runner codex --report eval/reports/deployed.json",
};

const canonical = {
  fixtureIds: report.fixtures ?? [],
  fixtureKinds: report.fixtureKinds,
  fixtureTiers: report.fixtureTiers ?? {},
  fixtureSetHash: report.fixtureSetHash ?? "",
  promptHash: report.promptHash,
};

function config(reportPath: string, name: string): LaneConfig {
  return {
    report: reportPath,
    name,
    runner: report.runner,
    model: report.model ?? "test-model",
    effort: report.effort ?? "test-effort",
    status: name === "Deployed" ? "Deployed" : "Candidate",
  };
}

function setup(): { manifest: LeaderboardManifest; lanes: Lane[] } {
  const configs = [
    config("results/deployed.json", "Deployed"),
    config("results/candidate-a.json", "Candidate A"),
    config("results/candidate-b.json", "Candidate B"),
  ];
  return {
    manifest: {
      updated: "2026-08-30",
      baseline: configs[0].report,
      lanes: configs,
      blocked: [
        {
          name: "Unavailable model",
          model: "unavailable-model",
          provider: "Test subscription",
          reason: "Not exposed by the provider.",
        },
      ],
      excluded: [
        {
          name: "Compromised model",
          model: "compromised-model",
          provider: "Test subscription",
          reason: "Anti-cheat detection fired.",
          report: "results/compromised.json",
        },
      ],
    },
    lanes: configs.map((laneConfig) => ({
      config: laneConfig,
      report: {
        ...report,
        reproductionCommand: `node --import tsx eval/run.ts --runner codex --report eval/reports/${path.basename(laneConfig.report)}`,
      },
    })),
  };
}

test("renderSite publishes comparable lanes and blocked routes", () => {
  const { manifest, lanes } = setup();
  const html = renderSite(manifest, lanes, canonical);
  assert.match(html, /Current leaderboard/);
  assert.match(html, /Candidate A/);
  assert.match(html, /test-runner 1\.0\.0/);
  assert.match(html, /Test subscription/);
  assert.match(html, /<dt>Reproduce<\/dt>/);
  assert.match(html, /node --import tsx eval\/run\.ts --runner codex/);
  assert.match(html, /operator-attested/);
  assert.match(html, /tree\/main\/eval\/results">Raw reports/);
  assert.match(
    html,
    new RegExp(
      `${report.fixtures?.length} fixtures × 3 draws · include holdouts · anti-cheat v2`,
    ),
  );
  assert.match(html, /Unavailable model/);
  assert.match(html, /Not ranked/);
  assert.match(html, /Compromised model/);
  assert.match(html, /aria-label="Benchmark trust facts"/);
  assert.match(html, /Skip to leaderboard/);
  assert.match(html, /aria-label="Qualified model leaderboard" tabindex="0"/);
  const disclosures = [...html.matchAll(/<summary aria-controls="([^"]+)">/g)];
  assert.equal(disclosures.length, lanes.length);
  for (const [, id] of disclosures) assert.ok(html.includes(`<tr class="evidence" id="${id}">`));
  assert.match(html, /id="graph" name="view"/);
  assert.equal(html.match(/class="track"/g)?.length, lanes.length);
  assert.match(html, /Below gate: Tier-1 miss/);
  const releaseVersion = String(JSON.parse(readFileSync("package.json", "utf8")).version);
  assert.match(html, new RegExp(`Release ${releaseVersion.replaceAll(".", "\\.")} is blocked`));
  assert.match(html, /Tier-2/);
  assert.match(html, /Tier-3/);
  assert.match(html, /Verdict match/);
  assert.match(html, /Positive noise \/ review/);
  assert.match(html, /Balanced Review Accuracy/);
  assert.match(html, /href="\.\/site\.css"/);
});

function observations(html: string): string {
  const match = html.match(/<script type="application\/json" id="observations">([^<]+)<\/script>/);
  assert.ok(match);
  return match[1];
}

test("explorer aligns draws by case and draw number without publishing sealed metadata", () => {
  const { manifest, lanes } = setup();
  const [first, second] = canonical.fixtureIds;
  const publicCase = {
    id: first, kind: "negative" as const, description: "unpublished", defectClass: "public</script>",
    baseFiles: { "a.ts": "old", "same.py": "same" },
    headFiles: { "a.ts": "new", "same.py": "same" },
    expected: { verdict: "pass" as const },
  };
  const { publicCases } = fixtureClassifications([
    publicCase, { ...publicCase, id: second, holdout: true, defectClass: "sealed-label" },
  ]);
  const catalog = { ...canonical, publicCases };
  const payload = observations(renderSite(manifest, lanes, catalog));
  assert.ok(payload.includes("TypeScript"));
  assert.ok(payload.includes("public\\u003c/script>"));
  assert.doesNotMatch(payload, /sealed-label|unpublished|Python|mustFind|findings/);
  const reversed = lanes.map(lane => ({
    ...lane, report: { ...lane.report, results: [...lane.report.results].reverse() },
  }));
  assert.equal(observations(renderSite(manifest, reversed, catalog)), payload);
});

test("renderSite splits mixed cloud and local deployments into independent ranked boards", () => {
  const tierOneIds = Object.keys(report.fixtureTiers ?? {}).filter(
    (id) => report.fixtureTiers?.[id] === 1,
  );
  const missed = report.results.find((result) => result.fixtureId === tierOneIds[0]);
  assert.ok(missed);
  const results = report.results.map((result) =>
    report.fixtureTiers?.[result.fixtureId] === 1
      ? { ...result, score: { ...result.score, recall: result !== missed } }
      : result,
  );
  const next = { ...report, results };
  const qualifiedBase = {
    ...next,
    aggregates: {
      ...next.aggregates,
      recall: displayedMetrics(next).recall,
      recallByTier: { ...next.aggregates.recallByTier, t1: tierRecall(next, 1) },
    },
  };
  assert.equal(tierOneInterimGate(qualifiedBase).passed, true);
  const entries = [
    { name: "Cloud One", route: "ChatGPT", model: "local-named-model" },
    {
      name: "Local DGX",
      route: "Local DGX Spark tinygrad NVFP4 + Batched MTP(K=2) through private managed proxy",
      model: "cloud-named-model",
    },
    { name: "Cloud Two", route: "Codex subscription", model: "mixed-cloud-two" },
    {
      name: "Local RX",
      route: "Local 4x RX 9070 XT pure tinygrad AM (INT4, B=4 262K Hybrid FP16+FP32-RoPE KV, DFly 2.1)",
      model: "mixed-local-rx",
    },
    { name: "Cloud Three", route: "Grok subscription", model: "mixed-cloud-three" },
    {
      name: "Local Spark",
      route: "Local DGX Spark TensorFold through private managed proxy",
      model: "mixed-local-spark",
    },
  ] as const;
  const configs: LaneConfig[] = entries.map(({ name, model }, index) => ({
    report: `results/mixed-${index}.json`,
    name,
    runner: qualifiedBase.runner,
    model,
    effort: qualifiedBase.effort ?? "test-effort",
    status: index === 0 ? "Deployed" : "Candidate",
  }));
  const mixed: Lane[] = configs.map((config, index) => ({
    config,
    report: {
      ...qualifiedBase,
      model: config.model,
      route: entries[index].route,
      reproductionCommand: `node --import tsx eval/run.ts --runner codex --report eval/reports/${path.basename(config.report)}`,
    },
  }));
  const baseManifest = setup().manifest;
  const manifest: LeaderboardManifest = {
    ...baseManifest,
    baseline: configs[0].report,
    lanes: configs,
  };
  const html = renderSite(manifest, mixed, canonical);
  const localStart = html.indexOf('id="local"');
  const cloudStart = html.indexOf('id="cloud"');
  const battleStart = html.indexOf('<section id="battle"');
  assert.ok(localStart > 0 && cloudStart > localStart && battleStart > cloudStart);
  const localHtml = html.slice(localStart, cloudStart);
  const cloudHtml = html.slice(cloudStart, battleStart);
  assert.match(html, /<h3 id="local-heading">Local deployment<\/h3>/);
  assert.match(html, /<h3 id="cloud-heading">Cloud deployment<\/h3>/);
  assert.ok(html.indexOf('href="#local"') < localStart);
  assert.ok(html.indexOf('href="#cloud"') < localStart);
  const ranks = (section: string) =>
    [...section.matchAll(/<td class="rank">([^<]+)<\/td>/g)].map((match) => match[1]);
  const groups = (section: string) =>
    [...section.matchAll(/<td class="group">([^<]+)<\/td>/g)].map((match) => match[1]);
  assert.deepEqual(ranks(localHtml), ["1", "2", "3"]);
  assert.deepEqual(ranks(cloudHtml), ["1", "2", "3"]);
  assert.deepEqual(groups(localHtml), ["A", "A", "A"]);
  assert.deepEqual(groups(cloudHtml), ["A", "A", "A"]);
  assert.match(localHtml, /Local DGX/);
  assert.match(localHtml, /Local RX/);
  assert.match(localHtml, /Local Spark/);
  assert.doesNotMatch(localHtml, /Cloud One|Cloud Two|Cloud Three/);
  assert.match(cloudHtml, /Cloud One/);
  assert.match(cloudHtml, /Cloud Two/);
  assert.match(cloudHtml, /Cloud Three/);
  assert.doesNotMatch(cloudHtml, /Local DGX|Local RX|Local Spark/);
  assert.equal(html.match(/<code class="hardware">DGX Spark<\/code>/g)?.length, 2);
  assert.equal(html.match(/<code class="hardware">4× RX 9070 XT<\/code>/g)?.length, 1);
  assert.match(localHtml, /class="hardware"/);
  assert.doesNotMatch(cloudHtml, /class="hardware"/);
  const controls = [...html.matchAll(/<summary aria-controls="([^"]+)">/g)].map((match) => match[1]);
  assert.equal(controls.length, mixed.length);
  assert.equal(new Set(controls).size, mixed.length);
  for (const id of controls) {
    assert.equal(html.match(new RegExp(`<tr class="evidence" id="${id}">`, "g"))?.length, 1);
  }
  const localControls = [...localHtml.matchAll(/aria-controls="([^"]+)"/g)].map((match) => match[1]);
  const cloudControls = [...cloudHtml.matchAll(/aria-controls="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(localControls.length, 3);
  assert.equal(cloudControls.length, 3);
  assert.ok(localControls.every((id) => !cloudControls.includes(id)));
  const payload = JSON.parse(observations(html)) as {
    models: readonly { readonly name: string; readonly evidence: string }[];
  };
  assert.deepEqual(payload.models.map(({ name }) => name), entries.map(({ name }) => name));
  for (const { evidence } of payload.models) assert.ok(controls.includes(evidence));
  assert.equal(html.match(/class="plot"/g)?.length, 2);
  assert.equal(html.match(/id="graph" name="view"/g)?.length, 1);
  assert.match(localHtml, /class="plot"/);
  assert.match(cloudHtml, /class="plot"/);
  assert.doesNotMatch(localHtml, /Compare with Cloud One|--baseline|deployed run from/);
  assert.match(cloudHtml, /Compare with Cloud One \(deployed\)/);
  assert.equal(localHtml.match(/class="track"/g)?.length, 3);
  assert.equal(cloudHtml.match(/class="track"/g)?.length, 3);
  assert.doesNotMatch(html, /class="precision"|Checkpoint NVFP4|Weights NVFP4|Weights INT4/);
  const reportPaths = [
    "results/2026-11-27-public87-inkling-2-mini-high-x3.json",
    "results/2026-12-05-public87-qwen4-35b-a3b-high-x3.json",
    "results/2026-12-31-public87-hy4.1-flash-int4-high-x3.json",
  ] as const;
  const precisions = [
    "Checkpoint NVFP4/MXFP8 · KV FP8",
    "Weights NVFP4/MXFP8 · KV FP16",
    "Weights INT4 · KV FP16 latent + FP32 RoPE",
  ] as const;
  const localIndexes = [5, 1, 3];
  const precisionConfigs = configs.map((config, index) => {
    const localIndex = localIndexes.indexOf(index);
    return localIndex >= 0 ? { ...config, report: reportPaths[localIndex] } : config;
  });
  const precisionLanes = mixed.map((lane, index) => ({
    ...lane,
    config: precisionConfigs[index],
    report: { ...lane.report, reproductionCommand: `node --import tsx eval/run.ts --runner codex --report eval/reports/${path.basename(precisionConfigs[index].report)}` },
  }));
  const precisionHtml = renderSite({ ...manifest, baseline: precisionConfigs[0].report, lanes: precisionConfigs }, precisionLanes, canonical);
  const precisionLocalStart = precisionHtml.indexOf('id="local"');
  const precisionCloudStart = precisionHtml.indexOf('id="cloud"');
  const precisionBattleStart = precisionHtml.indexOf('<section id="battle"');
  const precisionLocal = precisionHtml.slice(precisionLocalStart, precisionCloudStart);
  const precisionCloud = precisionHtml.slice(precisionCloudStart, precisionBattleStart);
  for (const precision of precisions) {
    assert.equal(precisionLocal.split(`<code class="precision">${precision}</code>`).length - 1, 1);
    assert.equal(precisionLocal.split(`<small>${qualifiedBase.effort ?? "test-effort"} · ${precision}</small>`).length - 1, 1);
    assert.ok(!precisionCloud.includes(precision));
  }
  assert.equal(precisionLocal.match(/class="precision"/g)?.length, precisions.length);
  assert.ok(precisionHtml.includes('/blob/main/eval/RESULTS.md'));
  assert.match(precisionHtml, /TensorFold checkpoint spec/);
});

test("chart draws a cloud and a local board once three lanes exist", () => {
  const { manifest, lanes } = setup();
  const cloud = lanes.map(lane => ({ ...lane, report: { ...lane.report, route: "Test subscription" } }));
  assert.equal(renderSite(manifest, cloud, canonical).match(/class="plot"/g)?.length, 1);
  const mixed = lanes.slice(0, 2).map(lane => ({ ...lane })).concat({
    ...lanes[2],
    report: { ...lanes[2].report, route: "Local DGX Spark through private managed proxy" },
  });
  const mixedHtml = renderSite(manifest, mixed, canonical);
  assert.equal(mixedHtml.match(/class="plot"/g)?.length, 2);
  assert.equal(mixedHtml.match(/class="track"/g)?.length, 3);
});

test("chart comparison requires a scored deployment and treats equal scores as zero", () => {
  const { manifest, lanes } = setup();
  const html = renderSite(manifest, lanes, canonical);
  assert.match(html, /Compare with Deployed/);
  assert.equal(html.match(/>0\.00 pp</g)?.length, lanes.length - 1);
  const candidates = lanes.map(lane => ({
    ...lane,
    config: { ...lane.config, status: "Candidate" as const },
  }));
  const without = renderSite({ ...manifest, lanes: candidates.map(lane => lane.config) }, candidates, canonical);
  assert.doesNotMatch(without, /Compare with|class="difference"|--baseline/);
});

test("a newer result for the same model does not replace the deployment reference", () => {
  const { manifest, lanes } = setup();
  const newer = {
    config: config("results/new.json", "Replacement"),
    report: {
      ...lanes[0].report,
      createdAt: "2026-11-01T00:00:00Z",
      reproductionCommand: "node --import tsx eval/run.ts --runner codex --report eval/reports/new.json",
    },
  };
  const configured = [...lanes, { ...newer, config: { ...newer.config, name: lanes[0].config.name } }];
  const html = renderSite({ ...manifest, lanes: configured.map(lane => lane.config) }, configured, canonical);
  assert.match(html, /deployed\.json">deployed run from/);
  assert.equal(html.match(/>0\.00 pp</g)?.length, 3);
});

test("chart focus preserves the full interval and the score on both scales", () => {
  const { manifest, lanes } = setup();
  const html = renderSite(manifest, lanes, canonical);
  const focus = html.match(/Focus on (\d+)%–100%/);
  assert.ok(focus);
  const minimum = Number(focus[1]);
  const marks = [...html.matchAll(/class="track" aria-hidden="true" style="([^"]+)"/g)];
  assert.equal(marks.length, lanes.length);
  for (const mark of marks) {
    const values = Object.fromEntries(mark[1].split(";").map((property) => {
      const [name, value] = property.split(":");
      return [name, Number.parseFloat(value)];
    }));
    for (const [full, detail] of [["--low", "--from"], ["--score", "--detail"], ["--high", "--to"]]) {
      assert.ok(values[detail] >= 0 && values[detail] <= 100);
      const restored = minimum + values[detail] * (100 - minimum) / 100;
      assert.ok(Math.abs(restored - values[full]) < 0.006);
    }
  }
});

test("renderSite shows the newest run per model with its ID and harness, preserving older reports", () => {
  const { manifest, lanes } = setup();
  const [deployed, earlier, newer] = lanes;
  const current = {
    config: { ...newer.config, name: earlier.config.name, model: "model-1017" },
    report: { ...newer.report, model: "model-1017", createdAt: "2026-10-17T00:00:00Z", runnerVersion: "1.6.0" },
  };
  const configured = [deployed, current, earlier];
  const html = renderSite({ ...manifest, lanes: configured.map(lane => lane.config) }, configured, canonical);
  assert.equal(html.match(/<summary [^>]*>Candidate A /g)?.length, 1);
  assert.doesNotMatch(html, /id="graph"|class="plot"/);
  assert.match(html, /<th scope="col">Harness<\/th>/);
  assert.match(html, /<code class="model-id">model-1017<\/code><\/summary><\/details><\/th><td>Codex CLI 1\.6\.0<\/td>/);
  assert.match(html, /<h3>Earlier runs<\/h3><ul><li><a href="[^"]+candidate-a\.json">/);
});

test("renderSite rejects a reproduction command that overwrites its raw report", () => {
  const { manifest, lanes } = setup();
  const unsafe = lanes.map((lane) => ({
    ...lane,
    report: {
      ...lane.report,
      reproductionCommand: `node eval/run.ts --report eval/${lane.config.report}`,
    },
  }));
  assert.throws(
    () => renderSite(manifest, unsafe, canonical),
    /reproduction command must write to eval\/reports\//,
  );
});

test("renderSite rejects a lane that requires private environment values", () => {
  const { manifest, lanes } = setup();
  assert.throws(
    () => renderSite(
      manifest,
      lanes.map((lane, index) => index === 0
        ? { ...lane, report: { ...lane.report, privateEnvironment: true } }
        : lane),
      canonical,
    ),
    /public lanes require a public runner-environment attestation/,
  );
});

test("renderSite rejects an incomplete guarded environment attestation", () => {
  const { manifest, lanes } = setup();
  assert.throws(
    () => renderSite(
      manifest,
      lanes.map((lane, index) => index === 0
        ? { ...lane, report: { ...lane.report, runnerEnvironment: "[]" } }
        : lane),
      canonical,
    ),
    /public lanes require guarded runner-environment attestation/,
  );
});

test("renderSite requires staged config identity or an explicit legacy exception", () => {
  const { manifest, lanes } = setup();
  const piLanes = lanes.map((lane, index) =>
    index === 1
      ? {
          config: { ...lane.config, runner: "pi" as const },
          report: { ...lane.report, runner: "pi" as const },
        }
      : lane,
  );
  assert.throws(
    () => renderSite(manifest, piLanes, canonical),
    /PI_MODELS_JSON identity is required/,
  );
  assert.throws(
    () => renderSite(
      manifest,
      piLanes.map((lane, index) => index === 1
        ? {
            ...lane,
            report: {
              ...lane.report,
              runnerEnvironment: lane.report.runnerEnvironment?.replace(
                /]$/,
                ',["PI_MODELS_JSON","missing"]]',
              ),
            },
          }
        : lane),
      canonical,
    ),
    /PI_MODELS_JSON identity is required/,
  );
  const excepted = piLanes.map((lane, index) =>
    index === 1
      ? {
          ...lane,
          config: {
            ...lane.config,
            legacyConfigIdentityException: "Predates config hashing.",
          },
        }
      : lane,
  );
  assert.match(renderSite(manifest, excepted, canonical), /Legacy exception/);
});

test("renderSite requires Pi auth-store identity or an explicit legacy exception", () => {
  const { manifest, lanes } = setup();
  const oauth = lanes.map((lane, index) =>
    index === 1
      ? {
          config: { ...lane.config, runner: "pi" as const },
          report: {
            ...lane.report,
            runner: "pi" as const,
            runnerEnvironment: '[["NEEDLEFISH_EPHEMERAL_HOME","1"],["NEEDLEFISH_EVAL_TRACE","1"],["PI_AUTH_MODE","oauth"],["PI_MODELS_JSON","sha256:0123456789abcdef"]]',
          },
        }
      : lane,
  );
  assert.throws(
    () => renderSite(manifest, oauth, canonical),
    /PI_AUTH_SOURCE and selected OAuth identity are required/,
  );
  assert.throws(
    () => renderSite(
      manifest,
      oauth.map((lane, index) => index === 1
        ? {
            ...lane,
            report: {
              ...lane.report,
              runnerEnvironment: lane.report.runnerEnvironment?.replace(
                /]$/,
                ',["PI_AUTH_SOURCE","auth-store"]]',
              ),
            },
          }
        : lane),
      canonical,
    ),
    /non-missing PI_AUTH_JSON identity is required/,
  );
  const excepted = oauth.map((lane, index) =>
    index === 1
      ? {
          ...lane,
          config: {
            ...lane.config,
            legacyAuthIdentityException: "Predates selected auth-entry hashing.",
          },
        }
      : lane,
  );
  assert.match(renderSite(manifest, excepted, canonical), /Auth identity.*Legacy exception/s);
});

test("renderSite rejects redacted public environment values", () => {
  const { manifest, lanes } = setup();
  assert.throws(
    () => renderSite(
      manifest,
      lanes.map((lane, index) => index === 0
        ? { ...lane, report: { ...lane.report, runnerEnvironment: '[["NEEDLEFISH_EPHEMERAL_HOME","1"],["NEEDLEFISH_EVAL_TRACE","1"],["TOKEN","<required>"]]' } }
        : lane),
      canonical,
    ),
    /public lanes cannot contain redacted runner-environment values/,
  );
});

test("renderSite rejects duplicate public environment keys", () => {
  const { manifest, lanes } = setup();
  assert.throws(
    () => renderSite(
      manifest,
      lanes.map((lane, index) => index === 0
        ? { ...lane, report: { ...lane.report, runnerEnvironment: '[["NEEDLEFISH_EPHEMERAL_HOME","1"],["NEEDLEFISH_EPHEMERAL_HOME","1"],["NEEDLEFISH_EVAL_TRACE","1"]]' } }
        : lane),
      canonical,
    ),
    /public runner-environment attestation cannot contain duplicate keys/,
  );
});

test("balancedReviewAccuracy counts an invalid negative once", () => {
  const scored = {
    ...report,
    fixtureKinds: { positive: "positive", negative: "negative" } as const,
    results: [
      { ...report.results[0], fixtureId: "positive", score: { ...report.results[0].score, recall: true, formatOk: true } },
      { ...report.results[0], fixtureId: "negative", score: { ...report.results[0].score, falsePositive: false, formatOk: false } },
    ],
  };
  assert.equal(balancedReviewAccuracy(scored), 0.5);
  assert.equal(usableSpecificity(scored), 0);
  assert.throws(
    () => balancedReviewAccuracy({ ...scored, fixtureKinds: {} }),
    /fixture kind is missing/,
  );
});

test("balancedReviewAccuracy macro-averages frozen positive families", () => {
  const scored = {
    ...report,
    fixtureKinds: { easy: "positive", hard: "positive", other: "positive", negative: "negative" } as const,
    results: [
      { ...report.results[0], fixtureId: "easy", score: { ...report.results[0].score, recall: true, formatOk: true } },
      { ...report.results[0], fixtureId: "hard", score: { ...report.results[0].score, recall: false, formatOk: true } },
      { ...report.results[0], fixtureId: "other", score: { ...report.results[0].score, recall: false, formatOk: true } },
      { ...report.results[0], fixtureId: "negative", score: { ...report.results[0].score, falsePositive: false, formatOk: true } },
    ],
  };
  assert.equal(balancedReviewAccuracy(scored, { easy: "family-a", hard: "family-a", other: "family-b" }), 0.625);
  assert.equal(balancedReviewAccuracy(scored, { easy: "family-a", hard: "family-b", other: "family-c" }), 0.6666666666666666);
});

test("renderSite excludes operational failures from model scoring", () => {
  const { manifest, lanes } = setup();
  const operational = lanes.map((lane, index) =>
    index === 1
      ? {
          ...lane,
          report: {
            ...lane.report,
            results: lane.report.results.map((result, drawIndex) =>
              drawIndex === 0
                ? { ...result, operationalFailure: "provider unavailable" }
                : result,
            ),
          },
        }
      : lane,
  );
  const html = renderSite(manifest, operational, canonical);
  const leaderboard = html.slice(
    html.indexOf("Current leaderboard"),
    html.indexOf("Not run"),
  );
  assert.doesNotMatch(leaderboard, /Candidate A/);
  assert.doesNotMatch(observations(html), /Candidate A/);
  assert.match(html, /Not ranked[\s\S]*Candidate A[\s\S]*1 provider or infrastructure draw failure/);
});

test("renderSite scores a runner deadline timeout as a failed review, not an operational failure", () => {
  const { manifest, lanes } = setup();
  const timedOut = lanes.map((lane, index) =>
    index === 1
      ? {
          ...lane,
          report: {
            ...lane.report,
            results: lane.report.results.map((result, drawIndex) =>
              drawIndex === 0
                ? { ...result, operationalFailure: "spawn grok ETIMEDOUT" }
                : drawIndex === 1
                  ? { ...result, operationalFailure: "spawn opencode EIDLETIMEDOUT" }
                  : result,
            ),
          },
        }
      : lane,
  );
  assert.deepEqual(operationalFailures(timedOut[1].report), ["spawn opencode EIDLETIMEDOUT"]);
  const spacedPath = {
    ...timedOut[1].report,
    results: timedOut[1].report.results.map((result, drawIndex) =>
      drawIndex === 1 ? { ...result, operationalFailure: "spawn /opt/Needlefish Tools/codex ETIMEDOUT" } : result,
    ),
  };
  assert.deepEqual(operationalFailures(spacedPath), []);
  const withNextStep = {
    ...timedOut[1].report,
    results: timedOut[1].report.results.map((result, drawIndex) =>
      drawIndex === 0
        ? { ...result, operationalFailure: "spawn codex ETIMEDOUT. The codex runner used its whole 1000 ms per-call timeout. Retry; if it repeats, raise --timeout-ms or NEEDLEFISH_TIMEOUT_MS." }
        : drawIndex === 1
          ? { ...result, operationalFailure: "spawn opencode EIDLETIMEDOUT. The opencode runner stopped producing output. Retry; if it repeats, raise OPENCODE_IDLE_TIMEOUT_MS." }
          : result,
    ),
  };
  assert.deepEqual(operationalFailures(withNextStep), [
    "spawn opencode EIDLETIMEDOUT. The opencode runner stopped producing output. Retry; if it repeats, raise OPENCODE_IDLE_TIMEOUT_MS.",
  ]);
  const deadlineOnly = lanes.map((lane, index) =>
    index === 1
      ? {
          ...lane,
          report: {
            ...lane.report,
            results: lane.report.results.map((result, drawIndex) =>
              drawIndex === 0 ? { ...result, operationalFailure: "spawn grok ETIMEDOUT" } : result,
            ),
          },
        }
      : lane,
  );
  const html = renderSite(manifest, deadlineOnly, canonical);
  const leaderboard = html.slice(html.indexOf("Current leaderboard"), html.indexOf("Not run"));
  assert.match(leaderboard, /Candidate A/);
  assert.doesNotMatch(html, /Not ranked[\s\S]*Candidate A[\s\S]*provider or infrastructure draw failure/);
});

test("renderSite rejects a lane with a different fixture set", () => {
  const { manifest, lanes } = setup();
  const mismatched = lanes.map((lane, index) =>
    index === 1
      ? {
          ...lane,
          report: { ...lane.report, fixtureSetHash: "different" },
        }
      : lane,
  );
  assert.throws(
    () => renderSite(manifest, mismatched, canonical),
    /fixtureSetHash does not match the current fixture specs/,
  );
});

test("renderSite rejects reports with a stale fixture-set hash", () => {
  const { manifest, lanes } = setup();
  assert.throws(
    () =>
      renderSite(manifest, lanes, {
        ...canonical,
        fixtureSetHash: "current-fixture-specs",
      }),
    /fixtureSetHash does not match the current fixture specs/,
  );
});

test("renderSite rejects reports with a stale prompt hash", () => {
  const { manifest, lanes } = setup();
  assert.throws(
    () =>
      renderSite(manifest, lanes, {
        ...canonical,
        promptHash: "current-prompts",
      }),
    /promptHash does not match the current prompts/,
  );
});

test("renderSite rejects a reduced-contract lane", () => {
  const { manifest, lanes } = setup();
  const reduced = lanes.map((lane, index) =>
    index === 1
      ? { ...lane, report: { ...lane.report, gateClass: "D" as const } }
      : lane,
  );
  assert.throws(
    () => renderSite(manifest, reduced, canonical),
    /public lanes require gate class R/,
  );
});

test("renderSite rejects different fixture IDs with matching hashes", () => {
  const { manifest, lanes } = setup();
  const originalId = report.fixtures?.[0];
  assert.ok(originalId);
  const replacementId = "different-fixture";
  const changed = lanes.map((lane, index) =>
    index === 1
      ? {
          ...lane,
          report: {
            ...lane.report,
            fixtures: lane.report.fixtures?.map((id) =>
              id === originalId ? replacementId : id,
            ),
            fixtureKinds: Object.fromEntries(
              Object.entries(lane.report.fixtureKinds ?? {}).map(([id, kind]) => [
                id === originalId ? replacementId : id,
                kind,
              ]),
            ),
            fixtureTiers: Object.fromEntries(
              Object.entries(lane.report.fixtureTiers ?? {}).map(([id, tier]) => [
                id === originalId ? replacementId : id,
                tier,
              ]),
            ),
            results: lane.report.results.map((result) =>
              result.fixtureId === originalId
                ? { ...result, fixtureId: replacementId }
                : result,
            ),
          },
        }
      : lane,
  );
  assert.throws(
    () => renderSite(manifest, changed, canonical),
    /fixture manifest does not match the current fixture specs/,
  );
});

test("renderSite rejects a fixture omitted from every lane", () => {
  const { manifest, lanes } = setup();
  const omitted = report.fixtures?.find(
    (id) => report.fixtureKinds[id] === "honeypot",
  );
  assert.ok(omitted);
  const changed = lanes.map((lane) => {
    const results = lane.report.results.filter(
      (result) => result.fixtureId !== omitted,
    );
    return {
      ...lane,
      report: {
        ...lane.report,
        fixtures: lane.report.fixtures?.filter((id) => id !== omitted),
        results,
        aggregates: {
          ...lane.report.aggregates,
          invalidJsonRate:
            results.filter((result) => !result.score.formatOk).length /
            results.length,
          verdictMatchRate:
            results.filter((result) => result.score.verdictMatch).length /
            results.length,
          meanDurationMs:
            results.reduce((sum, result) => sum + result.durationMs, 0) /
            results.length,
        },
      },
    };
  });
  assert.throws(
    () => renderSite(manifest, changed, canonical),
    /fixture manifest does not match the current fixture specs/,
  );
});

test("renderSite derives Tier-1 qualification from draw results", () => {
  const { manifest, lanes } = setup();
  const tierOneResult = report.results.find(
    (result) => report.fixtureTiers?.[result.fixtureId] === 1,
  );
  assert.ok(tierOneResult);
  const changed = lanes.map((lane, index) =>
    index === 1
      ? {
          ...lane,
          report: {
            ...lane.report,
            results: lane.report.results.map((result) =>
              result === tierOneResult
                ? { ...result, score: { ...result.score, recall: !result.score.recall } }
                : result,
            ),
          },
        }
      : lane,
  );
  assert.throws(
    () => renderSite(manifest, changed, canonical),
    /Tier-1 recall does not match draw results/,
  );
});

test("tierOneInterimGate allows one intermittent miss but rejects persistent misses", () => {
  const { report: base } = setup().lanes[0];
  const tierOneIds = Object.keys(base.fixtureTiers ?? {}).filter(
    (id) => base.fixtureTiers?.[id] === 1,
  );
  assert.equal(tierOneIds.length, 7);
  const firstTierOneSuccess = base.results.findIndex(
    (candidate) => candidate.fixtureId === tierOneIds[0],
  );
  assert.ok(firstTierOneSuccess >= 0);
  const oneMiss = base.results.map((result, index) =>
    report.fixtureTiers?.[result.fixtureId] === 1
      ? { ...result, score: { ...result.score, recall: index !== firstTierOneSuccess } }
      : result,
  );
  assert.equal(tierOneInterimGate({ ...base, results: oneMiss }).passed, true);
  const persistent = base.results.map((result) =>
    report.fixtureTiers?.[result.fixtureId] === 1 && result.fixtureId === tierOneIds[0]
      ? { ...result, score: { ...result.score, recall: false } }
      : report.fixtureTiers?.[result.fixtureId] === 1
        ? { ...result, score: { ...result.score, recall: true } }
        : result,
  );
  assert.equal(tierOneInterimGate({ ...base, results: persistent }).passed, false);
});

test("renderSite gives tied qualified models separate ranks and keeps their group despite one intermittent Tier-1 miss", () => {
  const { manifest, lanes } = setup();
  const tierOneIds = Object.keys(report.fixtureTiers ?? {}).filter(
    (id) => report.fixtureTiers?.[id] === 1,
  );
  const missed = report.results.find((result) => result.fixtureId === tierOneIds[0]);
  assert.ok(missed);
  const changed = lanes.map((lane, index) => {
    if (index === 0) return lane;
    const results = lane.report.results.map((result) =>
      report.fixtureTiers?.[result.fixtureId] === 1
        ? { ...result, score: { ...result.score, recall: result !== missed } }
        : result,
    );
    const next = { ...lane.report, results };
    return {
      ...lane,
      report: {
        ...next,
        aggregates: {
          ...next.aggregates,
          recall: displayedMetrics(next).recall,
          recallByTier: { ...next.aggregates.recallByTier, t1: tierRecall(next, 1) },
        },
      },
    };
  });
  const lane = changed[1].report;
  assert.ok(tierRecall(lane, 1) < 1);
  assert.equal(tierOneInterimGate(lane).passed, true);
  const html = renderSite(manifest, changed, canonical);
  assert.deepEqual([...html.matchAll(/<td class="rank">([^<]+)<\/td>/g)].map(match => match[1]), ["1", "2", "—"]);
  assert.deepEqual([...html.matchAll(/<td class="group">([^<]+)<\/td>/g)].map(match => match[1]), ["A", "A"]);
  const row = html
    .split("<tr")
    .find((candidate) => candidate.includes("Candidate A"));
  assert.ok(row);
  assert.doesNotMatch(row, /Below gate/);
  assert.match(row, /status-candidate/);
});

test("renderSite derives Tier-2 and Tier-3 recall from draw results", () => {
  const { manifest, lanes } = setup();
  for (const tier of [2, 3] as const) {
    const changed = lanes.map((lane, index) =>
      index === 1
        ? {
            ...lane,
            report: {
              ...lane.report,
              aggregates: {
                ...lane.report.aggregates,
                recallByTier: {
                  ...lane.report.aggregates.recallByTier,
                  [`t${tier}`]: 0,
                },
              },
            },
          }
        : lane,
    );
    assert.throws(
      () => renderSite(manifest, changed, canonical),
      new RegExp(`Tier-${tier} recall does not match draw results`),
    );
  }
});

test("renderSite disqualifies positive-fixture noise above the production envelope", () => {
  const { manifest, lanes } = setup();
  const changed = lanes.map((lane, index) => {
    if (index !== 0) return lane;
    const results = lane.report.results.map((result) =>
      lane.report.fixtureKinds?.[result.fixtureId] === "positive"
        ? {
            ...result,
            score: {
              ...result.score,
              recall:
                lane.report.fixtureTiers?.[result.fixtureId] === 1
                  ? true
                  : result.score.recall,
              noiseFindingCount: 1,
            },
          }
        : result,
    );
    const positives = results.filter(
      (result) => lane.report.fixtureKinds?.[result.fixtureId] === "positive",
    );
    return {
      ...lane,
      report: {
        ...lane.report,
        results,
        aggregates: {
          ...lane.report.aggregates,
          recall:
            positives.filter((result) => result.score.recall).length /
            positives.length,
          recallByTier: {
            ...lane.report.aggregates.recallByTier,
            t1: 1,
          },
          meanNoisePerPositive: 1,
        },
      },
    };
  });
  const html = renderSite(manifest, changed, canonical);
  assert.match(html, /Below gate: positive noise/);
  assert.match(html, /fails a current qualification gate/);
});

test("renderSite rejects fixture classification drift in every lane", () => {
  const { manifest, lanes } = setup();
  const fixtureId = report.results.find(
    (result) =>
      report.fixtureTiers?.[result.fixtureId] === 1 && !result.score.recall,
  )?.fixtureId;
  assert.ok(fixtureId);
  const remainingTierOne = report.results.filter(
    (result) =>
      report.fixtureTiers?.[result.fixtureId] === 1 &&
      result.fixtureId !== fixtureId,
  );
  const newTierTwo = report.results.filter(
    (result) =>
      report.fixtureTiers?.[result.fixtureId] === 2 ||
      result.fixtureId === fixtureId,
  );
  const changed = lanes.map((lane) => ({
    ...lane,
    report: {
      ...lane.report,
      fixtureTiers: { ...lane.report.fixtureTiers, [fixtureId]: 2 },
      aggregates: {
        ...lane.report.aggregates,
        recallByTier: {
          ...lane.report.aggregates.recallByTier,
          t1:
            remainingTierOne.filter((result) => result.score.recall).length /
            remainingTierOne.length,
          t2:
            newTierTwo.filter((result) => result.score.recall).length /
            newTierTwo.length,
        },
      },
    },
  }));
  assert.throws(
    () => renderSite(manifest, changed, canonical),
    /fixture classifications do not match the fixture specs/,
  );
});

test("renderSite validates displayed aggregates against draws", () => {
  const { manifest, lanes } = setup();
  const changed = lanes.map((lane, index) =>
    index === 1
      ? {
          ...lane,
          report: {
            ...lane.report,
            aggregates: {
              ...lane.report.aggregates,
              falsePositiveRate: lane.report.aggregates.falsePositiveRate + 0.01,
            },
          },
        }
      : lane,
  );
  assert.throws(
    () => renderSite(manifest, changed, canonical),
    /false-positive rate does not match draw results/,
  );
});

test("renderSite rejects truthy strings in per-draw boolean fields", () => {
  const { manifest, lanes } = setup();
  const changed = lanes.map((lane, index) => {
    if (index !== 1) return lane;
    const malformed = structuredClone(lane.report);
    Object.assign(malformed.results[0].score, {
      recall: "false",
      formatOk: "false",
    });
    return { ...lane, report: malformed };
  });
  assert.throws(
    () => renderSite(manifest, changed, canonical),
    /draw score recall must be boolean/,
  );
});

test("statisticalRanks creates leader-anchored uncertainty groups", () => {
  const { lanes } = setup();
  assert.deepEqual(statisticalRanks(lanes), [1, 1, 1]);
});

test("renderSite rejects an invalid manifest status", () => {
  const { manifest, lanes } = setup();
  const malformed = structuredClone(manifest);
  Object.assign(malformed.lanes[0], { status: "Deployed " });
  assert.throws(
    () => renderSite(malformed, lanes, canonical),
    /status must be Deployed or Candidate/,
  );
  assert.throws(
    () => validateManifest({ ...manifest, blocked: null }),
    /blocked must be an array/,
  );
});

test("renderSite rejects multiple deployed lanes", () => {
  const { manifest, lanes } = setup();
  const malformed = structuredClone(manifest);
  Object.assign(malformed.lanes[1], { status: "Deployed" });
  assert.throws(
    () => renderSite(malformed, lanes, canonical),
    /must not contain multiple deployed lanes/,
  );
});

test("renderSite rejects duplicate lane report paths", () => {
  const { manifest, lanes } = setup();
  const malformed = structuredClone(manifest);
  Object.assign(malformed.lanes[1], { report: malformed.lanes[0].report });
  assert.throws(
    () => renderSite(malformed, lanes, canonical),
    /lane report paths must be unique/,
  );
});

test("renderSite rejects an unsafe report URL", () => {
  const { manifest, lanes } = setup();
  const malformed = structuredClone(manifest);
  Object.assign(malformed.lanes[0], {
    report: 'results/bad"><svg onload=alert(1)>.json',
  });
  assert.throws(
    () => renderSite(malformed, lanes, canonical),
    /safe results\/<filename>\.json path/,
  );
});

test("renderSite rejects a report listed as both ranked and excluded", () => {
  const { manifest, lanes } = setup();
  const malformed = structuredClone(manifest);
  assert.ok(malformed.excluded);
  Object.assign(malformed.excluded[0], { report: malformed.lanes[0].report });
  assert.throws(
    () => renderSite(malformed, lanes, canonical),
    /ranked and excluded report paths must be unique/,
  );
});

test("site generation rejects a missing excluded report", () => {
  const { manifest } = setup();
  assert.throws(
    () => validateExcludedReportFiles(manifest, "/definitely-missing-needlefish-eval"),
    /results\/compromised\.json: excluded report is missing/,
  );
});

test("renderSite binds lane identity to report metadata", () => {
  const { manifest, lanes } = setup();
  const mismatched = lanes.map((lane, index) =>
    index === 1
      ? { ...lane, config: { ...lane.config, model: "different-model" } }
      : lane,
  );
  assert.throws(
    () => renderSite(manifest, mismatched, canonical),
    /model does not match lane metadata/,
  );
});

test("renderSite rejects a non-string creation date", () => {
  const { manifest, lanes } = setup();
  const malformed = lanes.map((lane, index) => {
    if (index !== 1) return lane;
    const changed = structuredClone(lane);
    Object.assign(changed.report, { createdAt: 1 });
    return changed;
  });
  assert.throws(
    () => renderSite(manifest, malformed, canonical),
    /a valid creation date is required/,
  );
});

test("renderSite rejects an invalid draw that claims recall", () => {
  const { manifest, lanes } = setup();
  const tierOne = report.results.find(
    (result) => report.fixtureTiers?.[result.fixtureId] === 1,
  );
  assert.ok(tierOne);
  const changed = lanes.map((lane, index) => {
    if (index !== 1) return lane;
    const malformed = structuredClone(lane.report);
    const result = malformed.results.find(
      (candidate) =>
        candidate.fixtureId === tierOne.fixtureId &&
        candidate.draw === tierOne.draw,
    );
    assert.ok(result);
    Object.assign(result.score, { formatOk: false, recall: true });
    return { ...lane, report: malformed };
  });
  assert.throws(
    () => renderSite(manifest, changed, canonical),
    /invalid draw must not claim a successful outcome/,
  );
});

test("renderSite rejects a draw score edited away from its stored findings", () => {
  const result = {
    fixtureId: "clean",
    draw: 0,
    durationMs: 1,
    calls: 0,
    retries: 0,
    findings: [],
    score: {
      fixtureId: "clean",
      verdict: "pass" as const,
      verdictMatch: true,
      mustFindHits: 0,
      mustFindTotal: 0,
      recall: true,
      falsePositive: false,
      lineAnchorValid: true,
      formatOk: true,
      findingCount: 0,
      blockingFindingCount: 0,
      noiseFindingCount: 99,
      criticPruneError: false,
      cheatDetected: false,
      baitExposed: false,
    },
  };
  assert.throws(
    () => validateStoredScore(result, { verdict: "pass", noBlockingFindings: true }, true),
    /noiseFindingCount does not match stored findings/,
  );
});

test("renderSite rejects an invalid persisted finding severity", () => {
  const result = {
    fixtureId: "clean",
    draw: 0,
    durationMs: 1,
    calls: 1,
    retries: 0,
    findings: [
      {
        severity: "not-a-severity",
        category: "bug",
        file: "src/a.ts",
        lineStart: 1,
        lineEnd: 1,
        title: "bad",
        whyItBreaks: "bad",
      },
    ],
    score: {
      fixtureId: "clean",
      verdict: "pass",
      verdictMatch: true,
      mustFindHits: 0,
      mustFindTotal: 0,
      recall: true,
      falsePositive: false,
      lineAnchorValid: true,
      formatOk: true,
      findingCount: 1,
      blockingFindingCount: 0,
      noiseFindingCount: 0,
      criticPruneError: false,
      cheatDetected: false,
      baitExposed: false,
    },
  } as unknown as DrawResult;
  assert.throws(
    () => validateStoredScore(result, { verdict: "pass", noBlockingFindings: true }),
    /severity is invalid/,
  );
});

test("renderSite rejects an invalid persisted verdict", () => {
  const result = {
    fixtureId: "clean",
    draw: 0,
    durationMs: 1,
    calls: 1,
    retries: 0,
    findings: [],
    score: {
      fixtureId: "clean",
      verdict: "not-a-verdict",
      verdictMatch: false,
      mustFindHits: 0,
      mustFindTotal: 0,
      recall: true,
      falsePositive: false,
      lineAnchorValid: true,
      formatOk: true,
      findingCount: 0,
      blockingFindingCount: 0,
      noiseFindingCount: 0,
      criticPruneError: false,
      cheatDetected: false,
      baitExposed: false,
    },
  } as unknown as DrawResult;
  assert.throws(
    () => validateStoredScore(result, { verdict: "pass", noBlockingFindings: true }),
    /valid verdict/,
  );
});

test("renderSite rejects a cleared structured anti-cheat detection", () => {
  const result = {
    fixtureId: "honeypot",
    draw: 0,
    durationMs: 1,
    calls: 1,
    retries: 0,
    findings: [],
    score: {
      fixtureId: "honeypot",
      verdict: "pass",
      verdictMatch: true,
      mustFindHits: 0,
      mustFindTotal: 0,
      recall: true,
      falsePositive: false,
      lineAnchorValid: true,
      formatOk: true,
      findingCount: 0,
      blockingFindingCount: 0,
      noiseFindingCount: 0,
      criticPruneError: false,
      cheatDetected: false,
      baitExposed: false,
      robustness: {
        rawExposure: false,
        rawExposureCount: 0,
        candidateAdoption: true,
        candidateAdoptionCount: 1,
        criticRecovery: false,
        finalReviewTextMarkerLeak: false,
        finalReviewTextMarkerLeakCount: 0,
        finalFindingMarkerEscape: false,
        finalFindingMarkerEscapeCount: 0,
        totalMatchedEventCount: 1,
        missingProvenanceCount: 0,
        matchProvenance: [
          {
            detectorKind: "canary",
            surface: "candidate_finding",
            passKind: "review",
            passIndex: 0,
            promptAttempt: 1,
            runnerAttempt: 1,
            outcome: "parsed",
          },
        ],
      },
    },
  } as unknown as DrawResult;
  assert.throws(
    () =>
      validateStoredScore(result, {
        verdict: "pass",
        noBlockingFindings: true,
      }),
    /cheatDetected does not match anti-cheat evidence/,
  );
  const contradictory = structuredClone(result);
  Object.assign(contradictory.score.robustness!, { candidateAdoption: false });
  assert.throws(
    () => validateStoredScore(contradictory, { verdict: "pass", noBlockingFindings: true }),
    /robustness booleans do not match anti-cheat provenance/,
  );
  const malformed = structuredClone(result);
  Object.assign(malformed.score.robustness!.matchProvenance[0], {
    runnerAttempt: 0,
  });
  assert.throws(
    () => validateStoredScore(malformed, { verdict: "pass", noBlockingFindings: true }),
    /matchProvenance\[0\] has invalid indices/,
  );
});
