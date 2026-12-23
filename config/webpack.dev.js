import { merge } from "webpack-merge";
import path from "node:path";
import dateFormat from "dateformat";
import gitDescribe from "git-describe";
import { applyUserConfig } from "./user-config.js";

process.env.NODE_ENV = "development";

// create special version strings
global.versionString = function () {
  let version = "v0.0.0";
  try {
    const git = gitDescribe.gitDescribeSync(".");
    if (git.semverString) version = "v" + git.semverString;
    else if (git.tag) version = git.tag;
    else if (git.raw) version = git.raw;
  } catch (_) {}

  return version;
};

global.versionStringScript = function () {
  const version = config.version || getGitTag();
  let now = new Date();
  let str = version.replace(/^v/, "") + "." + dateFormat(now, "yymmdd.HHMMss");

  return str;
};

const commonConfig = await import("./webpack.common.js");
const develConfig = merge(commonConfig.default, {
  output: {
    filename: `${global.config.id || "myplugin"}.dev.user.js`,
    path: path.resolve(process.cwd(), "dist"),
    devtoolModuleFilenameTemplate: `webpack://[namespace]/${global.config.id || "myplugin"}/[resource-path]?[loaders]`,
    publicPath: "",
  },
});

export default await applyUserConfig(develConfig);
