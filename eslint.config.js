import js from "@eslint/js";
import tseslint from "typescript-eslint";

// Match the test-only files excluded by tsconfig.build.json. Test files may
// cross layers to exercise real integrations; shipping code may not import them.
const testFiles = ["src/**/*.test.ts", "src/**/*test-fixtures.ts"];
const developmentImports = {
  regex: "(?:^|/)(?:eval|scripts)(?:/|$)|(?:\\.test|test-fixtures)(?:\\.[cm]?[jt]s)?$|^node:test(?:/|$)",
  message: "Shipping code must not depend on eval, scripts, or test-only modules.",
  caseSensitive: true,
};

// A NEEDLEFISH_* boolean flag is on only for "1". Hand-rolled comparisons drift
// from that contract one call site at a time, so they must use envFlagOn.
const envFlagComparisons = [["left", "right"], ["right", "left"]].flatMap(([env, literal]) => ["name", "value"].map((key) => ({
  selector: `BinaryExpression[operator=/^[!=]==?$/][${env}.object.object.name="process"][${env}.object.property.name="env"][${env}.property.${key}=/^NEEDLEFISH_/][${literal}.value=/^(?:0|1|true|false)$/]`,
  message: 'Read NEEDLEFISH_* boolean flags through envFlagOn (src/shared/env.ts); only "1" is on.',
})));

function dependencyBoundary(files, forbiddenLayers = []) {
  const patterns = [developmentImports];
  if (forbiddenLayers.length > 0) {
    patterns.push({
      regex: `^\\.{1,2}/(?:.*/)?(?:${forbiddenLayers.join("|")})(?:/|(?:\\.[cm]?[jt]s)?$)`,
      message: "Keep dependencies downward: CLI -> adapters -> core -> shared.",
      caseSensitive: true,
    });
  }
  return {
    files,
    ignores: testFiles,
    rules: {
      "no-restricted-imports": ["error", { patterns }],
      // The import rule handles static imports/re-exports, including types.
      // Cover literal dynamic imports and inline import types with the same policy.
      "no-restricted-syntax": ["error", ...envFlagComparisons, ...patterns.map(({ regex, message }) => ({
        selector: `:matches(ImportExpression, TSImportType)[source.value=/${regex.replaceAll("/", "\\u002F")}/]`,
        message,
      }))],
    },
  };
}

export default tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**", "artifacts/**", ".needlefish/**", "eval/reports/**", ".omo/**"],
  },
  // Suppression comments are not a way past a rule; fix the code or change the rule here.
  { linterOptions: { noInlineConfig: true } },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ["eval/**/*.ts"], ignores: ["eval/**/*.test.ts"], rules: { "no-restricted-syntax": ["error", ...envFlagComparisons] } },
  dependencyBoundary(["src/**/*.ts"]),
  dependencyBoundary(["src/adapters/**/*.ts"], ["cli"]),
  dependencyBoundary(["src/core/**/*.ts"], ["cli", "adapters"]),
  dependencyBoundary(["src/shared/**/*.ts"], ["cli", "adapters", "core"]),
);
