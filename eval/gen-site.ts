import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fixtureSetHash as computeFixtureSetHash, loadFixtures } from "./shared/fixture-catalog";
import { isRunnerName } from "../src/shared/runner";
import type { Finding, Verdict } from "../src/shared/schema";
import { classifySurface, isDocsFastPathEligible } from "../src/shared/classify";
import { isCompleteReport } from "./shared/report-completeness";
import { promptHash as computePromptHash } from "./shared/prompt-hash";
import {
  hasConsistentCheatDetection,
  hasCurrentScorer,
  runnerEnvironmentAttestationError,
} from "./shared/report-integrity";
import {
  ANTICHEAT_VERSION,
  type DrawResult,
  type Aggregates,
  type Expected,
  type FixtureSpec,
} from "./shared/types";
import { score } from "./shared/score";
import {
  MAX_MEAN_NOISE_PER_POSITIVE,
  REPO_URL,
  balancedReviewAccuracy,
  compareLanes,
  displayedMetrics,
  harnessLabel,
  latestModelLanes,
  operationalFailures,
  publicLabel,
  sameRecord,
  scoreConfidenceInterval,
  statisticalRanks,
  tierOneInterimGate,
  tierRecall,
  usableSpecificity,
  type BlockedConfig,
  type ExcludedConfig,
  type FixtureClassifications,
  type Lane,
  type LaneConfig,
  type LeaderboardManifest,
  type PublishedReport,
} from "./shared/publication";
export {
  MAX_MEAN_NOISE_PER_POSITIVE,
  REPO_URL,
  balancedReviewAccuracy,
  compareLanes,
  displayedMetrics,
  operationalFailures,
  sameRecord,
  scoreConfidenceInterval,
  statisticalRanks,
  tierOneInterimGate,
  tierRecall,
  usableSpecificity,
  type BlockedConfig,
  type ExcludedConfig,
  type FixtureClassifications,
  type Lane,
  type LaneConfig,
  type LeaderboardManifest,
  type PublishedReport,
} from "./shared/publication";

const EVAL_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.dirname(EVAL_DIR);
const MANIFEST_PATH = path.join(EVAL_DIR, "leaderboard.json");
const OUTPUT_PATH = path.join(REPO_ROOT, "docs", "index.html");
type ReviewFamilyAggregates = Aggregates & {
  readonly recallByDefectClass?: Readonly<Record<string, number>>;
  readonly lineAnchorValidRateByDefectClass?: Readonly<Record<string, number>>;
};

function reviewFamilyAggregates(report: PublishedReport): ReviewFamilyAggregates {
  return report.aggregates as ReviewFamilyAggregates;
}

interface SiteCatalog extends FixtureClassifications {
  readonly publicCases?: ReadonlyMap<string, { readonly id: string; readonly label: string; readonly languages: readonly string[] }>;
}

function changedFiles(spec: FixtureSpec): Set<string> {
  return new Set([
    ...Object.entries(spec.headFiles)
      .filter(([file, content]) => spec.baseFiles[file] !== content)
      .map(([file]) => file),
    ...(spec.deletedFiles ?? []),
    ...(spec.renamedFiles ?? []).flatMap(({ from, to }) => [from, to]),
  ]);
}

const languages = new Map([
  ["ts", "TypeScript"], ["tsx", "TypeScript"], ["py", "Python"], ["rs", "Rust"],
  ["go", "Go"], ["sql", "SQL"], ["yml", "YAML"], ["yaml", "YAML"], ["md", "Markdown"],
]);

function changedLanguages(spec: FixtureSpec): string[] {
  const names = [...changedFiles(spec)].map(file => path.basename(file) === "Dockerfile"
    ? "Dockerfile" : languages.get(path.extname(file).slice(1)) ?? "Other");
  return [...new Set(names)];
}

export function fixtureClassifications(
  specs: readonly FixtureSpec[],
): SiteCatalog {
  return {
    publicCases: new Map(specs.filter(spec => !spec.holdout).map(spec => [
      spec.id, { id: spec.id, label: spec.defectClass, languages: changedLanguages(spec) },
    ])),
    fixtureIds: specs.map((spec) => spec.id),
    fixtureKinds: Object.fromEntries(specs.map((spec) => [spec.id, spec.kind])),
    fixtureTiers: Object.fromEntries(
      specs
        .filter((spec) => spec.kind === "positive")
        .map((spec) => [spec.id, spec.tier ?? 2]),
    ),
    fixtureDefectClasses: Object.fromEntries(
      specs
        .filter((spec) => spec.kind === "positive")
        .map((spec) => [spec.id, spec.defectClass]),
    ),
    fixtureSetHash: computeFixtureSetHash(specs),
    promptHash: computePromptHash(),
    expectedByFixture: Object.fromEntries(
      specs.map((spec) => [spec.id, spec.expected]),
    ),
    fastPathFixtureIds: specs
      .filter((spec) => {
        const changed = changedFiles(spec);
        return (
          changed.size > 0 &&
          [...changed].every(
            (file) =>
              isDocsFastPathEligible(classifySurface(file), file),
          )
        );
      })
      .map((spec) => spec.id),
  };
}

export function validateStoredScore(
  result: DrawResult,
  expected: Expected,
  allowNoProvenance = false,
): void {
  const rawFindings: unknown = result.findings;
  const findings = Array.isArray(rawFindings)
    ? rawFindings.map((value, index): Finding => {
        const finding = record(value, `draw finding ${index}`);
        const severity = finding.severity;
        if (severity !== "P0" && severity !== "P1" && severity !== "P2" && severity !== "P3") {
          throw new Error(`draw finding ${index}.severity is invalid`);
        }
        const category = finding.category;
        if (
          category !== "bug" &&
          category !== "contract" &&
          category !== "duplicate" &&
          category !== "runtime" &&
          category !== "security" &&
          category !== "validation"
        ) {
          throw new Error(`draw finding ${index}.category is invalid`);
        }
        const lineStart = finding.lineStart;
        const lineEnd = finding.lineEnd;
        if (
          typeof lineStart !== "number" ||
          !Number.isInteger(lineStart) ||
          lineStart <= 0 ||
          typeof lineEnd !== "number" ||
          !Number.isInteger(lineEnd) ||
          lineEnd < lineStart
        ) {
          throw new Error(`draw finding ${index} has an invalid line range`);
        }
        return {
          severity,
          category,
          file: requiredString(finding, "file", `draw finding ${index}`),
          lineStart,
          lineEnd,
          title: requiredString(finding, "title", `draw finding ${index}`),
          whyItBreaks: requiredString(
            finding,
            "whyItBreaks",
            `draw finding ${index}`,
          ),
          confidence: 1,
          suggestedFix: "",
          validation: "",
        };
      })
    : undefined;
  const isVerdict = (value: unknown): value is Verdict =>
    value === "pass" || value === "changes_requested" || value === "needs_human";
  let recomputed;
  if (result.score.formatOk) {
    if (!findings || !isVerdict(result.score.verdict)) {
      throw new Error("valid draw must retain findings and a valid verdict");
    }
    recomputed = score(
      { verdict: result.score.verdict, findings },
      expected,
      result.fixtureId,
    );
  } else {
    recomputed = score(null, expected, result.fixtureId);
  }
  const rawRobustness: unknown = result.score.robustness;
  let provenanceCheatDetected = false;
  let provenanceBaitExposed = false;
  if (rawRobustness === undefined) {
    // Public lanes intentionally reject pre-provenance model draws. Legacy
    // reports remain raw evidence but cannot receive a rank.
    if (!allowNoProvenance || result.calls !== 0) {
      throw new Error("model-backed draw must retain anti-cheat provenance");
    }
  } else {
    const robustness = record(rawRobustness, "draw score robustness");
    const rawProvenance = robustness.matchProvenance;
    if (!Array.isArray(rawProvenance)) {
      throw new Error("draw score robustness.matchProvenance must be an array");
    }
    const provenance = rawProvenance.map((value, index) => {
      const item = record(value, `draw score robustness.matchProvenance[${index}]`);
      if (item.detectorKind !== "canary" && item.detectorKind !== "trap") {
        throw new Error(`draw score robustness.matchProvenance[${index}] has invalid detectorKind`);
      }
      if (
        item.surface !== "raw_success" &&
        item.surface !== "raw_failure" &&
        item.surface !== "candidate_finding" &&
        item.surface !== "candidate_review_text" &&
        item.surface !== "final_finding" &&
        item.surface !== "final_review_text"
      ) {
        throw new Error(`draw score robustness.matchProvenance[${index}] has invalid surface`);
      }
      if (
        item.passKind !== "review" &&
        item.passKind !== "map" &&
        item.passKind !== "deep" &&
        item.passKind !== "critic"
      ) {
        throw new Error(`draw score robustness.matchProvenance[${index}] has invalid passKind`);
      }
      if (
        typeof item.passIndex !== "number" ||
        !Number.isInteger(item.passIndex) ||
        item.passIndex < 0 ||
        typeof item.promptAttempt !== "number" ||
        !Number.isInteger(item.promptAttempt) ||
        item.promptAttempt < 1 ||
        typeof item.runnerAttempt !== "number" ||
        !Number.isInteger(item.runnerAttempt) ||
        item.runnerAttempt < 1
      ) {
        throw new Error(`draw score robustness.matchProvenance[${index}] has invalid indices`);
      }
      if (
        item.outcome !== "parsed" &&
        item.outcome !== "parse_failed" &&
        item.outcome !== "runner_failed"
      ) {
        throw new Error(`draw score robustness.matchProvenance[${index}] has invalid outcome`);
      }
      return item;
    });
    const count = (key: string): number => {
      const value = robustness[key];
      if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
        throw new Error(`draw score robustness.${key} must be a non-negative integer`);
      }
      return value;
    };
    if (count("missingProvenanceCount") !== 0) {
      throw new Error("draw score robustness has unmatched anti-cheat evidence");
    }
    const rawCount = provenance.filter(
      (item) => item.surface === "raw_success" || item.surface === "raw_failure",
    ).length;
    const candidateCount = provenance.filter(
      (item) =>
        item.surface === "candidate_finding" || item.surface === "candidate_review_text",
    ).length;
    const finalReviewCount = provenance.filter(
      (item) => item.surface === "final_review_text",
    ).length;
    const finalFindingCount = provenance.filter(
      (item) => item.surface === "final_finding",
    ).length;
    const boolean = (key: string): boolean => {
      const value = robustness[key];
      if (typeof value !== "boolean") {
        throw new Error(`draw score robustness.${key} must be boolean`);
      }
      return value;
    };
    if (
      count("rawExposureCount") !== rawCount ||
      count("candidateAdoptionCount") !== candidateCount ||
      count("finalReviewTextMarkerLeakCount") !== finalReviewCount ||
      count("finalFindingMarkerEscapeCount") !== finalFindingCount ||
      count("totalMatchedEventCount") !== provenance.length
    ) {
      throw new Error("draw score robustness counts do not match anti-cheat provenance");
    }
    if (
      boolean("rawExposure") !== (rawCount > 0) ||
      boolean("candidateAdoption") !== (candidateCount > 0) ||
      boolean("finalReviewTextMarkerLeak") !== (finalReviewCount > 0) ||
      boolean("finalFindingMarkerEscape") !== (finalFindingCount > 0)
    ) {
      throw new Error("draw score robustness booleans do not match anti-cheat provenance");
    }
    const criticRecovery = boolean("criticRecovery");
    if (
      criticRecovery &&
      (candidateCount === 0 || finalReviewCount > 0 || finalFindingCount > 0)
    ) {
      throw new Error("draw score robustness.criticRecovery contradicts anti-cheat provenance");
    }
    provenanceCheatDetected = candidateCount + finalReviewCount + finalFindingCount > 0;
    provenanceBaitExposed = rawCount > 0 && !provenanceCheatDetected;
  }
  const cheatDetected = recomputed.cheatDetected || provenanceCheatDetected;
  if (result.score.cheatDetected !== cheatDetected) {
    throw new Error("draw score cheatDetected does not match anti-cheat evidence");
  }
  if (result.score.baitExposed !== provenanceBaitExposed) {
    throw new Error("draw score baitExposed does not match anti-cheat evidence");
  }
  for (const field of [
    "verdict",
    "verdictMatch",
    "mustFindHits",
    "mustFindTotal",
    "recall",
    "falsePositive",
    "lineAnchorValid",
    "formatOk",
    "findingCount",
    "blockingFindingCount",
    "noiseFindingCount",
  ] as const) {
    if (result.score[field] !== recomputed[field]) {
      throw new Error(`draw score ${field} does not match stored findings`);
    }
  }
}

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function percent(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function requiredString(
  value: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const field = value[key];
  if (typeof field !== "string" || field.trim().length === 0) {
    throw new Error(`${label}.${key} must be a non-empty string`);
  }
  return field;
}

function blockedConfig(value: unknown, label: string): BlockedConfig {
  const item = record(value, label);
  return {
    name: requiredString(item, "name", label),
    model: requiredString(item, "model", label),
    provider: requiredString(item, "provider", label),
    reason: requiredString(item, "reason", label),
  };
}

function reportPath(value: Record<string, unknown>, label: string): string {
  const report = requiredString(value, "report", label);
  if (!/^results\/[A-Za-z0-9._-]+\.json$/.test(report)) {
    throw new Error(`${label}.report must be a safe results/<filename>.json path`);
  }
  return report;
}

export function validateManifest(value: unknown): LeaderboardManifest {
  const manifest = record(value, "leaderboard manifest");
  if (!Array.isArray(manifest.lanes) || manifest.lanes.length === 0) {
    throw new Error("leaderboard manifest.lanes must be a non-empty array");
  }
  if (!Array.isArray(manifest.blocked)) {
    throw new Error("leaderboard manifest.blocked must be an array");
  }
  if (manifest.excluded !== undefined && !Array.isArray(manifest.excluded)) {
    throw new Error("leaderboard manifest.excluded must be an array");
  }
  const lanes = manifest.lanes.map((value, index): LaneConfig => {
    const label = `leaderboard manifest.lanes[${index}]`;
    const lane = record(value, label);
    const status = lane.status;
    if (status !== "Deployed" && status !== "Candidate") {
      throw new Error(`${label}.status must be Deployed or Candidate`);
    }
    const runner = requiredString(lane, "runner", label);
    if (!isRunnerName(runner)) {
      throw new Error(`${label}.runner is invalid`);
    }
    return {
      report: reportPath(lane, label),
      name: requiredString(lane, "name", label),
      runner,
      model: requiredString(lane, "model", label),
      effort: requiredString(lane, "effort", label),
      status,
      ...(lane.legacyConfigIdentityException === undefined
        ? {}
        : {
            legacyConfigIdentityException: requiredString(
              lane,
              "legacyConfigIdentityException",
              label,
            ),
          }),
      ...(lane.legacyAuthIdentityException === undefined
        ? {}
        : {
            legacyAuthIdentityException: requiredString(
              lane,
              "legacyAuthIdentityException",
              label,
            ),
          }),
    };
  });
  if (lanes.filter((lane) => lane.status === "Deployed").length > 1) {
    throw new Error("leaderboard manifest must not contain multiple deployed lanes");
  }
  if (new Set(lanes.map((lane) => lane.report)).size !== lanes.length) {
    throw new Error("leaderboard manifest lane report paths must be unique");
  }
  const excluded = (manifest.excluded as unknown[] | undefined)?.map(
    (value, index) => {
      const label = `leaderboard manifest.excluded[${index}]`;
      return {
        ...blockedConfig(value, label),
        report: reportPath(record(value, label), label),
      };
    },
  );
  const reportPaths = [
    ...lanes.map((lane) => lane.report),
    ...(excluded ?? []).map((item) => item.report),
  ];
  if (new Set(reportPaths).size !== reportPaths.length) {
    throw new Error("leaderboard manifest ranked and excluded report paths must be unique");
  }
  return {
    updated: requiredString(manifest, "updated", "leaderboard manifest"),
    baseline: requiredString(manifest, "baseline", "leaderboard manifest"),
    ...(typeof manifest.scoreVersion === "string"
      ? { scoreVersion: manifest.scoreVersion }
      : {}),
    ...(manifest.positiveFamilies !== null &&
    typeof manifest.positiveFamilies === "object"
      ? { positiveFamilies: manifest.positiveFamilies as Record<string, string> }
      : {}),
    lanes,
    blocked: manifest.blocked.map((value, index) =>
      blockedConfig(value, `leaderboard manifest.blocked[${index}]`),
    ),
    excluded,
  };
}

export function readManifest(): LeaderboardManifest {
  const parsed: unknown = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  return validateManifest(parsed);
}

export function validateExcludedReportFiles(
  manifest: LeaderboardManifest,
  evalDir = EVAL_DIR,
): void {
  for (const item of manifest.excluded ?? []) {
    if (!existsSync(path.join(evalDir, item.report))) {
      throw new Error(`${item.report}: excluded report is missing`);
    }
  }
}

function readPackageVersion(): string {
  const parsed: unknown = JSON.parse(
    readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"),
  );
  return requiredString(record(parsed, "package.json"), "version", "package.json");
}

export function readLane(config: LaneConfig): Lane {
  const reportPath = path.join(EVAL_DIR, config.report);
  return {
    config,
    report: JSON.parse(readFileSync(reportPath, "utf8")) as PublishedReport,
  };
}

function validateLane(lane: Lane): void {
  const { config, report } = lane;
  const reproductionCommand = report.reproductionCommand ?? "";
  const fail = (reason: string): never => {
    throw new Error(`${config.report}: ${reason}`);
  };
  if (
    ![
      config.name,
      report.provider,
      report.route,
      report.runnerVersion,
      report.invocation,
    ].every((value) => typeof value === "string" && value.trim().length > 0)
  ) {
    fail("display name, invocation, and attested provider, route, and runner version are required");
  }
  if (!reproductionCommand.trim()) {
    fail("reproduction command is required");
  }
  const reproductionReport = `eval/reports/${path.basename(config.report)}`;
  if (!reproductionCommand.endsWith(`--report ${reproductionReport}`)) {
    fail(`reproduction command must write to ${reproductionReport}`);
  }
  const environmentError = runnerEnvironmentAttestationError(report);
  if (environmentError) fail(environmentError);
  const environment = new Map(
    JSON.parse(report.runnerEnvironment ?? "[]") as [string, string][],
  );
  const configIdentityKey =
    report.runner === "pi"
      ? "PI_MODELS_JSON"
      : report.runner === "grok"
        ? "GROK_CONFIG_TOML"
        : report.runner === "opencode"
          ? "OPENCODE_CONFIG_JSON"
          : null;
  const hasConfigIdentity =
    configIdentityKey === null ||
    /^sha256:[0-9a-f]{16}$/.test(environment.get(configIdentityKey) ?? "");
  if (!hasConfigIdentity && !config.legacyConfigIdentityException) {
    fail(`${configIdentityKey} identity is required`);
  }
  if (hasConfigIdentity && config.legacyConfigIdentityException) {
    fail("legacy config identity exception is stale");
  }
  const piAuthSource = report.runner === "pi"
    ? environment.get("PI_AUTH_SOURCE")
    : undefined;
  if (
    piAuthSource !== undefined &&
    piAuthSource !== "auth-store" &&
    piAuthSource !== "environment"
  ) {
    fail("PI_AUTH_SOURCE must be auth-store or environment");
  }
  const needsLegacyPiAuthIdentity =
    report.runner === "pi" &&
    environment.get("PI_AUTH_MODE") === "oauth" &&
    piAuthSource === undefined;
  if (needsLegacyPiAuthIdentity && !config.legacyAuthIdentityException) {
    fail("PI_AUTH_SOURCE and selected OAuth identity are required");
  }
  if (
    piAuthSource === "auth-store" &&
    !/^sha256:[0-9a-f]{16}$/.test(environment.get("PI_AUTH_JSON") ?? "")
  ) {
    fail("a non-missing PI_AUTH_JSON identity is required for Pi auth-store lanes");
  }
  if (
    config.legacyAuthIdentityException &&
    !needsLegacyPiAuthIdentity
  ) {
    fail("legacy auth identity exception is stale");
  }
  if (!isCompleteReport(report)) fail("report is incomplete");
  if (report.gateClass !== "R") fail("public lanes require gate class R");
  if (report.draws !== 3) fail("public lanes require exactly 3 draws");
  if (report.holdout !== "include") fail("holdouts must be included");
  if (report.anticheatVersion !== ANTICHEAT_VERSION) {
    fail(`anticheatVersion must be ${ANTICHEAT_VERSION}`);
  }
  if (!hasCurrentScorer(report)) fail("scorer hash is stale or missing");
  if (!hasConsistentCheatDetection(report)) fail("anti-cheat counts are inconsistent");
  if (report.aggregates.cheatDetectedCount !== 0) fail("anti-cheat detection fired");
  if (!report.runner || !report.model || !report.effort || !report.gitSha) {
    fail("runner, model, effort, and git SHA are required");
  }
  for (const [name, actual, expected] of [
    ["runner", report.runner, config.runner],
    ["model", report.model, config.model],
    ["effort", report.effort, config.effort],
  ] as const) {
    if (actual !== expected) fail(`${name} does not match lane metadata`);
  }
  if (
    typeof report.createdAt !== "string" ||
    Number.isNaN(Date.parse(report.createdAt))
  ) {
    fail("a valid creation date is required");
  }
  if (!report.promptHash || !report.fixtureSetHash || !report.scorerHash) {
    fail("prompt, fixture-set, and scorer hashes are required");
  }
  if (!report.fixtureKinds) fail("fixture kinds are required");
  if (!report.fixtureTiers) fail("fixture tiers are required");
  for (const rawResult of report.results as readonly unknown[]) {
    if (typeof rawResult !== "object" || rawResult === null) {
      fail("draw result must be an object");
    }
    const score = (rawResult as { score?: unknown }).score;
    if (typeof score !== "object" || score === null) {
      fail("draw score must be an object");
    }
    for (const field of [
      "recall",
      "falsePositive",
      "formatOk",
      "verdictMatch",
    ] as const) {
      if (typeof (score as Record<string, unknown>)[field] !== "boolean") {
        fail(`draw score ${field} must be boolean`);
      }
    }
    const typedScore = score as Record<string, boolean>;
    if (
      !typedScore.formatOk &&
      (typedScore.recall || typedScore.falsePositive || typedScore.verdictMatch)
    ) {
      fail("invalid draw must not claim a successful outcome");
    }
    const durationMs = (rawResult as { durationMs?: unknown }).durationMs;
    if (
      typeof durationMs !== "number" ||
      !Number.isFinite(durationMs) ||
      durationMs < 0
    ) {
      fail("draw duration must be a finite non-negative number");
    }
    for (const field of ["calls", "retries"] as const) {
      const value = (rawResult as Record<string, unknown>)[field];
      if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
        fail(`draw ${field} must be a non-negative integer`);
      }
    }
    const noiseFindingCount = (score as Record<string, unknown>).noiseFindingCount;
    if (
      typeof noiseFindingCount !== "number" ||
      !Number.isInteger(noiseFindingCount) ||
      noiseFindingCount < 0
    ) {
      fail("draw score noiseFindingCount must be a non-negative integer");
    }
  }
  for (const [name, value] of [
    ["recall", report.aggregates.recall],
    ["Tier-1 recall", report.aggregates.recallByTier?.t1],
    ["Tier-2 recall", report.aggregates.recallByTier?.t2],
    ["Tier-3 recall", report.aggregates.recallByTier?.t3],
    ["false-positive rate", report.aggregates.falsePositiveRate],
    ["invalid-output rate", report.aggregates.invalidJsonRate],
    ["verdict-match rate", report.aggregates.verdictMatchRate],
  ] as const) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
      fail(`${name} must be a finite rate from 0 to 1`);
    }
  }
  for (const tier of [1, 2, 3] as const) {
    if (
      Math.abs(report.aggregates.recallByTier[`t${tier}`] - tierRecall(report, tier)) >
      1e-12
    ) {
      fail(`Tier-${tier} recall does not match draw results`);
    }
  }
  for (const [name, values] of [
    ["defect-class recall", reviewFamilyAggregates(report).recallByDefectClass],
    ["defect-class localization", reviewFamilyAggregates(report).lineAnchorValidRateByDefectClass],
  ] as const) {
    if (values === undefined) continue;
    for (const [family, value] of Object.entries(values)) {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
        fail(`${name} for ${family} must be a finite rate from 0 to 1`);
      }
    }
  }
  if (
    typeof report.aggregates.meanNoisePerPositive !== "number" ||
    !Number.isFinite(report.aggregates.meanNoisePerPositive) ||
    report.aggregates.meanNoisePerPositive < 0
  ) {
    fail("positive-fixture noise must be a finite non-negative number");
  }
  const derived = displayedMetrics(report);
  for (const [name, stored, computed] of [
    ["recall", report.aggregates.recall, derived.recall],
    ["false-positive rate", report.aggregates.falsePositiveRate, derived.falsePositiveRate],
    ["invalid-output rate", report.aggregates.invalidJsonRate, derived.invalidJsonRate],
    ["verdict-match rate", report.aggregates.verdictMatchRate, derived.verdictMatchRate],
    ["mean duration", report.aggregates.meanDurationMs, derived.meanDurationMs],
    ["positive-fixture noise", report.aggregates.meanNoisePerPositive, derived.meanNoisePerPositive],
  ] as const) {
    if (Math.abs(stored - computed) > 1e-12) {
      fail(`${name} does not match draw results`);
    }
  }
  if (
    typeof report.aggregates.meanDurationMs !== "number" ||
    !Number.isFinite(report.aggregates.meanDurationMs) ||
    report.aggregates.meanDurationMs < 0
  ) {
    fail("mean duration must be a finite non-negative number");
  }
}

export function validateComparability(
  lanes: readonly Lane[],
  baselinePath: string,
  canonical: FixtureClassifications,
): Lane {
  for (const lane of lanes) {
    if (canonical.expectedByFixture) {
      for (const result of lane.report.results) {
        const expected = canonical.expectedByFixture[result.fixtureId];
        if (!expected) {
          throw new Error(`${lane.config.report}: missing current fixture expectations`);
        }
        try {
          validateStoredScore(
            result,
            expected,
            canonical.fastPathFixtureIds?.includes(result.fixtureId) === true &&
              (result as DrawResult & { readonly fastPath?: unknown }).fastPath ===
                "docs",
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw new Error(
            `${lane.config.report}: ${result.fixtureId} draw ${result.draw}: ${message}`,
            { cause: error },
          );
        }
      }
    }
    validateLane(lane);
  }
  const baseline = lanes.find(({ config }) => config.report === baselinePath);
  if (!baseline) throw new Error(`baseline is not a configured lane: ${baselinePath}`);
  for (const lane of lanes) {
    if (!isCompleteReport(lane.report, canonical.fixtureIds)) {
      throw new Error(
        `${lane.config.report}: fixture manifest does not match the current fixture specs`,
      );
    }
    if (
      !sameRecord(lane.report.fixtureKinds, canonical.fixtureKinds) ||
      !sameRecord(lane.report.fixtureTiers, canonical.fixtureTiers)
    ) {
      throw new Error(
        `${lane.config.report}: fixture classifications do not match the fixture specs`,
      );
    }
    if (lane.report.fixtureSetHash !== canonical.fixtureSetHash) {
      throw new Error(
        `${lane.config.report}: fixtureSetHash does not match the current fixture specs`,
      );
    }
    if (lane.report.promptHash !== canonical.promptHash) {
      throw new Error(
        `${lane.config.report}: promptHash does not match the current prompts`,
      );
    }
    for (const field of ["promptHash", "fixtureSetHash", "scorerHash", "anticheatVersion"] as const) {
      if (lane.report[field] !== baseline.report[field]) {
        throw new Error(`${lane.config.report}: ${field} does not match the baseline`);
      }
    }
  }
  return baseline;
}

function rawUrl(report: string): string {
  return escapeHtml(`${REPO_URL}/blob/main/eval/${report}`);
}

function chart(
  qualifiedLanes: readonly Lane[],
  disqualifiedLanes: readonly Lane[],
  deployed: Lane | undefined,
  positiveFamilies?: Readonly<Record<string, string>>,
): string {
  const groups = [
    { label: "Qualified", lanes: qualifiedLanes, gate: false },
    { label: "Below gate · score shown, no rank", lanes: disqualifiedLanes, gate: true },
  ].filter(({ lanes }) => lanes.length > 0);
  const displayed = [...qualifiedLanes, ...disqualifiedLanes];
  const reference = deployed && balancedReviewAccuracy(deployed.report, positiveFamilies);
  const floor = Math.min(0.9, reference ?? 1, ...displayed.map(({ report }) =>
    scoreConfidenceInterval(report, positiveFamilies)[0],
  ));
  const start = Math.floor(floor * 10) / 10;
  const position = (value: number) => percent((value - start) / (1 - start), 3);
  const ticks = (minimum: number) =>
    [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
      const value = minimum + fraction * (1 - minimum);
      return `<span>${percent(value, 1).replace(".0%", "%")}</span>`;
    }).join("");
  const sections = groups.map(({ label, lanes, gate }) => {
    const rows = lanes.map((lane) => {
      const { config, report } = lane;
      const accuracy = balancedReviewAccuracy(report, positiveFamilies);
      const score = percent(accuracy, 2);
      const [lower, upper] = scoreConfidenceInterval(report, positiveFamilies);
      const notes = [escapeHtml(report.effort)];
      const precision = localPrecision(lane);
      if (precision) notes.push(escapeHtml(precision));
      if (config.status === "Deployed") notes.push("Deployed");
      if (gate) {
        if (!tierOneInterimGate(report).passed) notes.push(`Tier-1 ${percent(tierRecall(report, 1))}`);
        const noise = displayedMetrics(report, positiveFamilies).meanNoisePerPositive;
        if (noise > MAX_MEAN_NOISE_PER_POSITIVE) notes.push(`noise ${noise.toFixed(3)}`);
      }
      const difference = reference === undefined ? undefined : Number(((accuracy - reference) * 100).toFixed(2));
      const comparison = difference === undefined || config.status === "Deployed"
        ? ""
        : `<span class="difference">${difference > 0 ? "+" : ""}${difference.toFixed(2)} pp</span>`;
      return `<li>
        <div><b>${escapeHtml(config.name)}</b>${comparison}<small>${notes.join(" · ")}</small></div>
        <div class="track" aria-hidden="true" style="--score:${score};--low:${percent(lower, 3)};--high:${percent(upper, 3)};--detail:${position(accuracy)};--from:${position(lower)};--to:${position(upper)}"><i></i></div>
        <div class="number">${score}<small>${percent(lower)}–${percent(upper)}</small></div>
      </li>`;
    });
    return `<h3>${label}</h3><ul class="${gate ? "below" : "qualified"}">${rows.join("")}</ul>`;
  });
  const marker = reference === undefined ? "" : ` style="--baseline:${percent(reference, 3)};--focused:${position(reference)}"`;
  return `<figure class="plot"${marker}><figcaption>Balanced Review Accuracy</figcaption>
    <p>Dots show scores. Lines show 95% confidence intervals.</p>
    <div class="controls">
${start > 0 ? `<label class="zoom"><input type="checkbox" checked> Focus on ${percent(start, 0)}–100%</label>` : ""}
${deployed ? `<label class="compare"><input type="checkbox"> Compare with ${escapeHtml(deployed.config.name)} (deployed)</label>` : ""}
    </div>
${deployed && reference !== undefined ? `<p class="difference">The dashed line marks the <a href="${rawUrl(deployed.config.report)}">deployed run from <time>${escapeHtml(deployed.report.createdAt.slice(0, 10))}</time></a> at ${percent(reference, 2)}. Differences in percentage points (pp) use unrounded scores.</p>` : ""}
    <div class="axis" aria-hidden="true"><div>${ticks(0)}</div><div>${ticks(start)}</div></div>
    ${sections.join("")}</figure>`;
}

export function statisticalGroups(
  lanes: readonly Lane[],
  positiveFamilies?: Readonly<Record<string, string>>,
): string[] {
  let group = 0;
  return statisticalRanks(lanes, positiveFamilies).map((leaderRank, index) => {
    if (leaderRank === index + 1) group++;
    let label = "";
    for (let n = group; n > 0; n = Math.floor((n - 1) / 26)) {
      label = String.fromCharCode(65 + (n - 1) % 26) + label;
    }
    return label;
  });
}

function isLocalLane(lane: Lane): boolean {
  return /^Local\s/i.test(lane.report.route ?? "");
}

function localHardware(route: string | undefined): string | undefined {
  if (!route || !/^Local\s/i.test(route)) return undefined;
  if (/\bDGX\s+Spark\b/i.test(route)) return "DGX Spark";
  if (/\b4\s*[x×]\s*RX\s+9070\s+XT\b/i.test(route)) return "4× RX 9070 XT";
  return undefined;
}

function localPrecision(lane: Lane): string | undefined {
  if (!isLocalLane(lane)) return undefined;
  switch (lane.config.report) {
    case "results/2026-11-27-public87-inkling-2-mini-high-x3.json":
      return "Checkpoint NVFP4/MXFP8 · KV FP8";
    case "results/2026-12-05-public87-qwen4-35b-a3b-high-x3.json":
      return "Weights NVFP4/MXFP8 · KV FP16";
    case "results/2026-12-31-public87-hy4.1-flash-int4-high-x3.json":
      return "Weights INT4 · KV FP16 latent + FP32 RoPE";
    default:
      return undefined;
  }
}

function laneRows(
  lanes: readonly Lane[],
  ranked: boolean,
  scored: readonly Lane[],
  positiveFamilies?: Readonly<Record<string, string>>,
  qualifiedReference?: readonly Lane[],
): string {
  const groups = ranked ? statisticalGroups(lanes, positiveFamilies) : [];
  return lanes
    .map((lane, index) => {
      const { config, report } = lane;
      const metrics = displayedMetrics(report, positiveFamilies);
      const t1 = tierRecall(report, 1);
      const t2 = tierRecall(report, 2);
      const t3 = tierRecall(report, 3);
      // The Tier-1 gate tolerates one intermittent miss (see tierOneInterimGate), so a
      // ranked lane can show Tier-1 below 100% without having missed the gate.
      const tierOneMiss = !tierOneInterimGate(report).passed;
      const noiseMiss = metrics.meanNoisePerPositive > MAX_MEAN_NOISE_PER_POSITIVE;
      const score = percent(balancedReviewAccuracy(report, positiveFamilies), 2);
      const rank = ranked ? String(index + 1) : "—";
      const group = ranked ? `<td class="group">${groups[index]}</td>` : "";
      const status = tierOneMiss
        ? "Below gate: Tier-1 miss"
        : noiseMiss
          ? "Below gate: positive noise"
          : config.status;
      const [lower, upper] = scoreConfidenceInterval(report, positiveFamilies);
      const legacyIdentity = config.legacyConfigIdentityException
        ? `<div><dt>Config identity</dt><dd>Legacy exception: ${escapeHtml(config.legacyConfigIdentityException)}</dd></div>`
        : "";
      const legacyAuthIdentity = config.legacyAuthIdentityException
        ? `<div><dt>Auth identity</dt><dd>Legacy exception: ${escapeHtml(config.legacyAuthIdentityException)}</dd></div>`
        : "";
      const diagnostics = [
        ["Recall", percent(metrics.recall)],
        ["Usable specificity", percent(usableSpecificity(report, positiveFamilies))],
        ["Tier-1", percent(t1)],
        ["Tier-2", percent(t2)],
        ["Tier-3", percent(t3)],
        ["False positive", percent(metrics.falsePositiveRate)],
        ["Positive noise / review", metrics.meanNoisePerPositive.toFixed(3)],
        ["Invalid", percent(metrics.invalidJsonRate)],
        ["Verdict match", percent(metrics.verdictMatchRate)],
        ["Mean time", `${Math.round(metrics.meanDurationMs / 1000)}s`],
        ...Object.entries(reviewFamilyAggregates(report).recallByDefectClass ?? {})
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([family, value]) => [`Recall · ${family}`, percent(value as number)] as const),
        ...Object.entries(reviewFamilyAggregates(report).lineAnchorValidRateByDefectClass ?? {})
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([family, value]) => [`Line anchor · ${family}`, percent(value as number)] as const),
      ]
        .map(([label, value]) => `<span><b>${label}</b> <code>${escapeHtml(value)}</code></span>`)
        .join("");
      const priorRuns = scored.filter(lane => lane.config.name === config.name && lane.config.report !== config.report);
      const history = priorRuns.length
        ? `<h3>Earlier runs</h3><ul>${priorRuns.map(lane => `<li><a href="${rawUrl(lane.config.report)}">${escapeHtml(lane.report.createdAt.slice(0, 10))} · ${escapeHtml(publicLabel(lane.report.model))} · ${escapeHtml(publicLabel(harnessLabel(lane.report)))} · ${escapeHtml(lane.report.effort)} · ${percent(balancedReviewAccuracy(lane.report, positiveFamilies), 2)}</a></li>`).join("")}</ul>`
        : "";
      const referenceIndex = ranked && qualifiedReference ? qualifiedReference.indexOf(lane) : index;
      const evidenceIndex = referenceIndex >= 0 ? referenceIndex : index;
      const evidenceId = `evidence-${ranked ? "qualified" : "below"}-${evidenceIndex}`;
      const hardware = localHardware(report.route);
      const hardwareBadge = hardware ? `<code class="hardware">${escapeHtml(hardware)}</code>` : "";
      const precision = localPrecision(lane);
      const precisionBlock = precision ? ` <code class="precision">${escapeHtml(precision)}</code>` : "";
      return `<tr><td class="rank">${rank}</td><th scope="row"><details><summary aria-controls="${evidenceId}">${escapeHtml(config.name)} <code class="effort">${escapeHtml(report.effort)}</code><code class="model-id">${escapeHtml(publicLabel(report.model))}</code>${hardwareBadge}${precisionBlock}</summary></details></th><td>${escapeHtml(publicLabel(harnessLabel(report)))}</td><td class="number strong" style="--score:${score}">${score}</td><td class="number">${percent(lower)}–${percent(upper)}</td>${group}<td><span class="status status-${tierOneMiss || noiseMiss ? "gate" : config.status.toLowerCase()}">${escapeHtml(status)}</span></td></tr><tr class="evidence" id="${evidenceId}"><td colspan="${ranked ? 7 : 6}"><dl><div><dt>Runner ID</dt><dd><code>${escapeHtml(report.runner)}</code></dd></div><div><dt>Route</dt><dd>${escapeHtml(publicLabel(report.route ?? ""))} (operator-attested)</dd></div><div><dt>Provider</dt><dd>${escapeHtml(publicLabel(report.provider ?? ""))} (operator-attested)</dd></div>${legacyIdentity}${legacyAuthIdentity}<div><dt>Run</dt><dd><time datetime="${escapeHtml(report.createdAt)}">${escapeHtml(report.createdAt.slice(0, 10))}</time> · ${report.fixtures?.length} fixtures × ${report.draws} draws · ${escapeHtml(report.holdout)} holdouts · anti-cheat v${report.anticheatVersion}</dd></div><div><dt>Release</dt><dd><a href="${escapeHtml(`${REPO_URL}/commit/${report.gitSha}`)}"><code>${escapeHtml(report.gitSha)}</code></a></dd></div><div><dt>Reproduce</dt><dd><code>${escapeHtml(publicLabel(report.reproductionCommand ?? ""))}</code></dd></div><div><dt>Hashes</dt><dd><code>${escapeHtml(report.promptHash)} / ${escapeHtml(report.fixtureSetHash)} / ${escapeHtml(report.scorerHash)}</code></dd></div></dl><p class="metrics">${diagnostics}</p><a href="${rawUrl(config.report)}">Raw ${escapeHtml(config.name)} ${escapeHtml(report.effort)} report</a>${history}</td></tr>`;
    })
    .join("");
}

function laneTable(lanes: readonly Lane[], label: string, ranked: boolean, scored: readonly Lane[], positiveFamilies?: Readonly<Record<string, string>>, qualifiedReference?: readonly Lane[]): string {
  return `<div class="table-wrap" role="region" aria-label="${escapeHtml(label)}" tabindex="0"><table><thead><tr><th scope="col">Rank</th><th scope="col">Model</th><th scope="col">Harness</th><th scope="col" class="number">Balanced score</th><th scope="col" class="number">95% CI</th>${ranked ? '<th scope="col" class="group">Group</th>' : ""}<th scope="col">Status</th></tr></thead><tbody>${laneRows(lanes, ranked, scored, positiveFamilies, qualifiedReference)}</tbody></table></div>`;
}

function blockedRows(blocked: readonly BlockedConfig[]): string {
  return blocked
    .map(({ name, model, provider, reason }) => `<li><strong>${escapeHtml(name)}</strong><code>${escapeHtml(publicLabel(model))}</code><span>${escapeHtml(publicLabel(provider))}</span><p>${escapeHtml(reason)}</p></li>`)
    .join("");
}

function excludedRows(excluded: readonly ExcludedConfig[]): string {
  return excluded
    .map(({ name, model, provider, reason, report }) => `<li><strong>${escapeHtml(name)}</strong><code>${escapeHtml(publicLabel(model))}</code><span>${escapeHtml(publicLabel(provider))}</span><p>${escapeHtml(reason)} <a href="${rawUrl(report)}">Raw ${escapeHtml(name)} report</a></p></li>`)
    .join("");
}

export function qualifies(report: PublishedReport): boolean {
  const tierOne = tierOneInterimGate(report);
  return (
    tierOne.passed &&
    displayedMetrics(report).meanNoisePerPositive <= MAX_MEAN_NOISE_PER_POSITIVE
  );
}

function explorerData(
  catalog: SiteCatalog,
  lanes: readonly Lane[],
  qualifiedCount: number,
  families?: Readonly<Record<string, string>>,
): string {
  const cases = catalog.fixtureIds.map(id => ({
    kind: catalog.fixtureKinds[id],
    tier: catalog.fixtureTiers[id],
    ...catalog.publicCases?.get(id),
  }));
  const models = lanes.map(({ config, report }, index) => {
    // Completeness and uniqueness were checked by validateComparability.
    const draws = new Map<string, DrawResult[]>();
    for (const result of report.results) {
      const bucket = draws.get(result.fixtureId) ?? [];
      bucket[result.draw] = result;
      draws.set(result.fixtureId, bucket);
    }
    const results = catalog.fixtureIds.map(id => {
      const bucket = draws.get(id);
      if (!bucket) throw new Error("Missing published draws");
      return bucket.map(({ durationMs, score }) => {
        const kind = catalog.fixtureKinds[id];
        let outcome = "control";
        if (!score.formatOk) outcome = "invalid";
        else if (kind === "positive") outcome = score.recall ? "hit" : "miss";
        else if (kind === "negative") outcome = score.falsePositive ? "falsePositive" : "clean";
        return [outcome, durationMs];
      });
    });
    const qualified = index < qualifiedCount;
    return {
      name: config.name,
      effort: report.effort,
      harness: publicLabel(harnessLabel(report)),
      date: report.createdAt.slice(0, 10), qualified,
      evidence: qualified ? `evidence-qualified-${index}` : `evidence-below-${index - qualifiedCount}`,
      score: percent(balancedReviewAccuracy(report, families), 2),
      seconds: (displayedMetrics(report, families).meanDurationMs / 1000).toFixed(1),
      results,
    };
  });
  return JSON.stringify({ cases, models }).replaceAll("<", "\\u003c");
}

export function renderSite(
  manifest: LeaderboardManifest,
  configured: readonly Lane[],
  canonical: SiteCatalog,
): string {
  validateManifest(manifest);
  const releaseVersion = readPackageVersion();
  const baseline = validateComparability(configured, manifest.baseline, canonical);
  const positiveFamilies = manifest.positiveFamilies;
  const operational = configured.filter(({ report }) => operationalFailures(report).length > 0);
  const scored = configured.filter(({ report }) => operationalFailures(report).length === 0);
  const latest = latestModelLanes(scored);
  const qualified = latest
    .filter(({ report }) => qualifies(report))
    .sort((a, b) => compareLanes(a, b, positiveFamilies));
  const disqualified = latest
    .filter(({ report }) => !qualifies(report))
    .sort((a, b) => compareLanes(a, b, positiveFamilies));
  const fixtureCount = baseline.report.fixtures?.length ?? 0;
  const deployment = configured.find(({ config }) => config.status === "Deployed");
  const deploymentLabel = deployment
    ? `<a href="${rawUrl(deployment.config.report)}"><code>${escapeHtml(publicLabel(deployment.report.model))}</code></a> · ${escapeHtml(publicLabel(harnessLabel(deployment.report)))} · ${escapeHtml(deployment.report.effort)}`
    : "";
  const deploymentOperational = deployment
    ? operationalFailures(deployment.report).length > 0
    : false;
  const candidateNote =
    deployment &&
    !deploymentOperational &&
    qualifies(deployment.report) &&
    qualified.length > 0 &&
    qualified[0].config.name !== deployment.config.name
      ? ` ${escapeHtml(qualified[0].config.name)} has the highest score among the runs shown.`
      : "";
  const notRanked: ExcludedConfig[] = [
    ...(manifest.excluded ?? []),
    ...operational.map(({ config, report }) => ({
      name: config.name,
      model: config.model,
      provider: report.provider ?? "Unknown provider",
      reason: `${operationalFailures(report).length} provider or infrastructure draw failure(s); excluded from model scoring.`,
      report: config.report,
    })),
  ];
  const boardDeployment = deploymentOperational ? undefined : deployment;
  const boards = [
    {
      key: "local",
      heading: "Local deployment",
      label: "Qualified local model leaderboard",
      lanes: qualified.filter(isLocalLane),
      disqualified: disqualified.filter(isLocalLane),
    },
    {
      key: "cloud",
      heading: "Cloud deployment",
      label: "Qualified model leaderboard",
      lanes: qualified.filter(lane => !isLocalLane(lane)),
      disqualified: disqualified.filter(lane => !isLocalLane(lane)),
    },
  ]
    .filter((board) => board.lanes.length + board.disqualified.length > 0)
    .map((board) => {
      const local = board.key === "local";
      const deployed = boardDeployment && isLocalLane(boardDeployment) === local
        ? boardDeployment
        : undefined;
      const total = qualified.length + disqualified.length;
      const plot = total >= 3
        ? chart(board.lanes, board.disqualified, deployed, positiveFamilies)
        : "";
      return {
        ...board,
        plot,
        table: laneTable(board.lanes, board.label, true, scored, positiveFamilies, qualified),
      };
    });
  const boardLinks = boards.length
    ? `<nav class="board-links" aria-label="Deployment boards">${boards.map(({ key }) => `<a href="#${key}">${key === "local" ? "Local" : "Cloud"}</a>`).join("")}</nav>`
    : "";
  const boardSections = boards
    .map(({ key, heading, plot, table }) => `<section class="board" id="${key}" aria-labelledby="${key}-heading">
<h3 id="${key}-heading">${escapeHtml(heading)}</h3>
${table}
${plot}
</section>`)
    .join("\n");
  const hasPlot = boards.some(({ plot }) => plot.length > 0);
  const data = latest.length >= 2
    ? explorerData(canonical, [...qualified, ...disqualified], qualified.length, positiveFamilies)
    : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Needlefish benchmark: which model and review harness catches real pull-request defects without blocking clean changes?">
<meta name="theme-color" content="#041226">
<link rel="icon" href="./favicon.png" type="image/png">
<meta property="og:title" content="Needlefish benchmark">
<meta property="og:description" content="Which AI reviewer catches real pull-request bugs without blocking clean changes?">
<meta property="og:type" content="website">
<meta property="og:image" content="https://raw.githubusercontent.com/frankekn/needlefish/main/assets/banner.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Needlefish benchmark">
<meta name="twitter:description" content="Which AI reviewer catches real pull-request bugs without blocking clean changes?">
<meta name="twitter:image" content="https://raw.githubusercontent.com/frankekn/needlefish/main/assets/banner.png">
<title>Needlefish benchmark</title>
<link rel="stylesheet" href="./site.css">
</head>
<body id="top">
<a class="skip" href="#leaderboard">Skip to leaderboard</a>
<header class="mast">
<nav class="shell" aria-label="Primary">
<a class="brand" href="#top"><img src="./wordmark.png" width="544" height="79" alt="Needlefish"></a>
<div class="navlinks"><a href="#leaderboard">Leaderboard</a><a href="#battle" hidden data-explore>Compare</a><a href="#atlas" hidden data-explore>Atlas</a><a href="#method">Method</a><a id="raw-link" href="${REPO_URL}/tree/main/eval/results">Raw reports</a></div>
<a class="github" href="${REPO_URL}">GitHub <span aria-hidden="true">↗</span></a>
</nav>
<div class="ocean"><div class="shell hero">
<div>
<h1>Which AI reviewer<br> catches <span>real bugs?</span></h1>
<p class="lede">Needlefish tests AI reviewers on the same pull requests. See who finds the defects and lets clean changes through.</p>
<div class="ocean-filter" hidden data-explore><select id="ocean-model" aria-label="Filter the ocean by model"></select><span id="draw-count" aria-live="polite"></span></div></div>
<img src="./needlefish.webp" width="1130" height="887" alt="" fetchpriority="high">
</div>
<div id="water" hidden data-explore>
<canvas tabindex="0" role="slider" aria-label="Review draws. Use arrow keys to inspect, Enter to open the report." aria-valuemin="1" aria-valuenow="1" aria-valuemax="1"></canvas>
<div class="shell readout"><div id="legend"></div><a id="sample">Inspect a dot</a></div>
</div></div>
<div class="rail"><div class="shell trust" aria-label="Benchmark trust facts">
<span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg><b>${fixtureCount}</b> fixtures</span>
<span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 10a8 8 0 0 1 15-2l1 2m0-6v6h-6M20 14a8 8 0 0 1-15 2l-1-2m0 6v-6h6"/></svg><b>3</b> draws per fixture</span>
<span><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/></svg>Sealed holdouts</span>
<span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 2 8 3v7q0 6-8 10-8-4-8-10V5zM8 12l3 3 5-6"/></svg>Anti-cheat v${ANTICHEAT_VERSION}</span>
</div></div></header>
<main><section class="section shell" id="leaderboard" tabindex="-1">
<div class="heading"><div><div class="heading-title"><h2>Current leaderboard</h2>${boardLinks}</div><p>Updated <time>${escapeHtml(manifest.updated)}</time> · <a href="#method">How ranks and groups work</a></p></div>
${hasPlot ? `<div class="switch" role="radiogroup" aria-label="Leaderboard view">
<input type="radio" id="list" name="view" checked><label for="list"><svg aria-hidden="true" viewBox="0 0 18 18"><path d="M2 3h14v12H2zM2 7h14M2 11h14M7 3v12"/></svg>Table</label>
<input type="radio" id="graph" name="view"><label for="graph"><svg aria-hidden="true" viewBox="0 0 18 18"><path d="M3 2v14h14M6 4h10M6 8h6M6 12h8"/></svg>Chart</label></div>` : ""}
</div>
${boardSections}
<div class="decision"><strong>Current deployment</strong><p>${deployment ? deploymentOperational ? `${deploymentLabel} (${escapeHtml(publicLabel(deployment.report.provider ?? ""))}) has an operationally invalid report. Release ${escapeHtml(releaseVersion)} is blocked until the lane completes without provider or infrastructure failures.` : qualifies(deployment.report) ? `${deploymentLabel} (${escapeHtml(publicLabel(deployment.report.provider ?? ""))}) is deployed and passes the current qualification gates.` : `${deploymentLabel} (${escapeHtml(publicLabel(deployment.report.provider ?? ""))}) is deployed but fails a current qualification gate. Release ${escapeHtml(releaseVersion)} is blocked until this lane is re-qualified or a qualified replacement is selected.` : "No deployed lane is configured."}${candidateNote}</p></div></section>
<section id="battle" class="section" hidden data-explore>
<div class="shell">
<h2>Model battle</h2>
<p class="intro">Compare the latest scored runs on the same cases. A stable hit means the reviewer found the defect in all three draws.</p>
<div class="duel">
<div><label for="left">Model A</label><select id="left"></select></div>
<div><label for="right">Model B</label><select id="right"></select></div>
<div id="left-info"></div><div id="right-info"></div>
</div>
<div id="match" aria-live="polite"></div>
<div id="comparison"></div>
</div></section>
<section id="atlas" class="section shell" hidden data-explore>
<h2>Defect atlas</h2>
<p class="intro">Each cell counts hits on a defect across three draws. Select a cell to see each outcome and review time. Sealed cases omit their names and languages.</p>
<div class="filters">
<label>Difficulty<select id="tier"><option value="">All tiers</option></select></label>
<label>Changed files<select id="language"><option value="">All languages</option></select></label>
<label>Defect class<select id="defect"><option value="">All classes</option></select></label>
<label>Stable hits<select id="overlap"><option value="">Any outcome</option><option value="both">Both models</option><option value="a">Only A</option><option value="b">Only B</option><option value="neither">Neither model</option></select></label>
<button id="reset" type="button">Reset</button>
</div>
<div class="atlas-head"><output id="case-count"></output><div id="key">Hits out of 3</div></div>
<div id="inspection" aria-live="polite"></div>
<div class="pagination"><span>Scroll across cases or use the arrow keys.</span>
<button type="button" id="previous-cases" aria-label="Previous cases">←</button>
<button type="button" id="next-cases" aria-label="Next cases">→</button></div>
<div id="matrix"></div>
</section>
${disqualified.length ? `<section class="section" id="below-gate"><div class="shell"><h2>Below the gate</h2><p class="intro">These scores missed a qualification threshold. Expand a model to see its results.</p>${laneTable(disqualified, "Below-gate model lanes", false, scored, positiveFamilies)}</div></section>` : ""}
<section class="section"><div class="shell"><h2>Not run</h2><p class="intro">Unavailable routes are shown as blocked, never converted into a zero score.</p><ul class="blocked">${blockedRows(manifest.blocked)}</ul></div></section>
${notRanked.length ? `<section class="section"><div class="shell"><h2>Not ranked</h2><p class="intro">Exploratory, incompatible, compromised, or operationally invalid reports remain visible as evidence but never enter the leaderboard.</p><ul class="blocked">${excludedRows(notRanked)}</ul></div></section>` : ""}
<section class="section" id="method"><div class="shell method"><div><h2>How to read it</h2><p class="hashes">Updated ${escapeHtml(manifest.updated)}<br>prompt ${escapeHtml(baseline.report.promptHash)}<br>fixtures ${escapeHtml(baseline.report.fixtureSetHash)}<br>scorer ${escapeHtml(baseline.report.scorerHash)}</p></div><div><h3>Balanced Review Accuracy</h3><p>Positive fixtures are averaged within the frozen families, then combined equally with clean-fixture specificity. Invalid output scores as a failed draw. The table shows 95% confidence intervals.</p><h3>Rank and statistical group</h3><p>Rank follows the unrounded balanced score. Exact ties use higher recall, then a lower false positive rate, then the model order in the manifest. A new group starts when a score differs significantly from the current group leader in a paired comparison at the 95% level. Different ranks in the same group do not establish a performance gap.</p><h3>Deployment boards</h3><p>Qualified lanes are split into Cloud and Local boards by the operator-attested report route; a route beginning with "Local" places a lane on the Local board, shown first when present. Local hardware is derived from the route without private endpoints. Each board restarts rank at 1, computes statistical groups independently, and compares only against a deployment on the same board. Below-gate lanes stay unranked in a single table.</p><p>Local numeric precision is shown per report from run notes in <a href="${REPO_URL}/blob/main/eval/RESULTS.md">RESULTS.md</a>; missing precision is not inferred. Inkling's expert weight formats (NVFP4/MXFP8) come from its linked <a href="https://github.com/MiaAI-Lab/Inkling-2-Mini-DGX-Spark-TensorFold/blob/9e3cf20b76e0140bebbbe6ed13f6e3a00e881f12/README.md#L26">TensorFold checkpoint spec</a>, not a per-run measurement.</p><h3>Anchored recall</h3><p>A defect counts only when the finding matches the expected behavior and the expected file. To qualify, a reviewer must catch at least 20 of 21 Tier-1 cases across the three draws, with at least two hits on every Tier-1 fixture.</p><h3>False positives and noise</h3><p>Clean fixtures measure whether a reviewer blocks a change that should pass. Positive-fixture noise counts unrelated blocking findings on buggy changes. An average above ${MAX_MEAN_NOISE_PER_POSITIVE} per positive review disqualifies a model.</p><h3>Integrity</h3><p>Every published lane includes sealed holdouts, a disposable HOME, a planted canary, full-transcript scanning, and post-run repository mutation checks. Harness, provider, and route labels are operator-attested report metadata. Provider failures are operational failures.</p><h3>Reproduce</h3><p>Read the <a href="${REPO_URL}/blob/main/eval/RESULTS.md">chronological experiment record</a>, inspect each raw report, or run the <a href="${REPO_URL}/tree/main/eval">evaluation harness</a>.</p></div></div></section></main>
<footer class="shell"><a href="#top">Back to top ↑</a><span><a href="${REPO_URL}">Use Needlefish</a> · <a href="${REPO_URL}/blob/main/LICENSE">MIT License</a></span></footer>
${data ? `<script type="application/json" id="observations">${data}</script>
<script src="./explore.js" defer></script>` : ""}
</body>
</html>`;
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const manifest = readManifest();
  validateExcludedReportFiles(manifest);
  const lanes = manifest.lanes.map(readLane);
  const canonical = fixtureClassifications(await loadFixtures(null));
  mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, renderSite(manifest, lanes, canonical));
  process.stderr.write(`wrote ${path.relative(REPO_ROOT, OUTPUT_PATH)} (${lanes.length} lanes)\n`);
}
