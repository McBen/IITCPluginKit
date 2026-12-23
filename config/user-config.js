import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { merge } from "webpack-merge";

const CONFIG_FILES = ["webpack.config.cjs", "webpack.config.js"];

/**
 * Apply the plugin's own webpack config (if there is one).
 * It can export an object (will be merged) or a function (gets the config and
 * either modifies it or returns a new one).
 *
 * Errors are not caught: a broken user config has to stop the build.
 */
export async function applyUserConfig(config) {
  const name = CONFIG_FILES.find((file) => fs.existsSync(path.resolve(file)));
  if (!name) return config;

  console.log(`loading user config ${name}`);
  const module = await import(pathToFileURL(path.resolve(name)).href);
  const userConfig = module.default;

  if (typeof userConfig === "function") {
    return (await userConfig(config)) ?? config;
  }
  return userConfig ? merge(config, userConfig) : config;
}
