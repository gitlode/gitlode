import { compilePattern, type PathMatcher } from "./matcher.js";

export interface PreparedRule {
  readonly matches: PathMatcher;
  readonly value: string;
}

type ConfigError = { readonly ok: false; readonly message: string };

type ConfigResult = { readonly ok: true; readonly rules: readonly PreparedRule[] } | ConfigError;

export function parseConfig(rawConfig: unknown): ConfigResult {
  if (!isRecord(rawConfig)) {
    return invalid("Expected an object with a rules array.");
  }
  const unknownConfigKey = Object.keys(rawConfig).find((key) => key !== "rules");
  if (unknownConfigKey !== undefined) {
    return invalid(`Unknown field "${unknownConfigKey}".`);
  }
  const rawRules = rawConfig["rules"];
  if (!Array.isArray(rawRules)) {
    return invalid('"rules" must be an array.');
  }

  const rules: PreparedRule[] = [];
  for (const [index, rule] of rawRules.entries()) {
    const field = `rules[${index}]`;
    if (!isRecord(rule)) {
      return invalid(`"${field}" must be an object.`);
    }
    const unknownRuleKey = Object.keys(rule).find((key) => key !== "pattern" && key !== "value");
    if (unknownRuleKey !== undefined) {
      return invalid(`Unknown field "${field}.${unknownRuleKey}".`);
    }
    const pattern = rule["pattern"];
    const value = rule["value"];
    if (typeof pattern !== "string" || pattern.length === 0) {
      return invalid(`"${field}.pattern" must be a non-empty string.`);
    }
    if (typeof value !== "string" || value.length === 0) {
      return invalid(`"${field}.value" must be a non-empty string.`);
    }

    try {
      rules.push({ matches: compilePattern(pattern), value });
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error;
      }
      return invalid(`"${field}.pattern" is invalid. ${error.message}`);
    }
  }

  return { ok: true, rules: rules.reverse() };
}

function invalid(message: string): ConfigError {
  return { ok: false, message: `Invalid plugin config. ${message}` };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
