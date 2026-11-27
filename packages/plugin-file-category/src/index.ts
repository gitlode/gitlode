import type { PluginFactory, PluginRuntimeContext, ProjectorPlugin } from "gitlode/plugin-api";

import { parseConfig, type PreparedRule } from "./config.js";
import { pathSegments } from "./matcher.js";

const factory: PluginFactory = (rawConfig) => {
  let runtime: PluginRuntimeContext | undefined;
  let rules: readonly PreparedRule[] | undefined;

  return {
    async init(runtimeContext) {
      runtime = runtimeContext;
      rules = undefined;
      const parsed = parseConfig(rawConfig);
      if (!parsed.ok) {
        runtime.error(parsed.message);
        return { type: "fatal" };
      }

      rules = parsed.rules;
      return { type: "ready" };
    },

    async project({ fact }) {
      if (!rules) {
        runtime?.error("Plugin used before successful initialization.");
        return { type: "fatal" };
      }
      if (fact.type !== "file-change" || rules.length === 0) {
        return { type: "skip" };
      }

      const path = pathSegments(fact.file.path);
      const winner = rules.find((rule) => rule.matches(path));
      return winner ? { type: "success", data: winner.value } : { type: "skip" };
    },
  } satisfies ProjectorPlugin;
};

export default factory;
