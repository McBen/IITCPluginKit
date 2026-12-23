import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import vm from "node:vm";
import { cleanup, packKit, Project } from "./helper.js";

const DEV_FILE = "dist/iitc_plugin_My_Test.dev.user.js";
const PROD_FILE = "dist/iitc_plugin_My_Test.user.js";

const succeeded = ({ code, output }) => assert.equal(code, 0, output);

const newPlugin = (name) => {
  const project = new Project(name);
  succeeded(project.init());
  return project;
};

/** Start the userscript like Tampermonkey does, IITC itself is not loaded yet */
const loadUserscript = (code) => {
  const context = { console };
  context.window = context;
  context.unsafeWindow = undefined;
  context.GM_info = {
    scriptHandler: "Tampermonkey",
    script: { name: "test script", version: "1.2.3" },
  };
  vm.runInNewContext(code, context);
  return context;
};

const checkUserscript = (code) => {
  assert.match(code, /^\/\/ ==UserScript==\n/);
  assert.match(code, /^\/\/ @name +IITC plugin: My Test$/m);
  assert.match(code, /^\/\/ @id +iitc_plugin_My_Test$/m);
  assert.match(code, /^\/\/ @version +\d+\.\d+/m);
  assert.match(code, /^\/\/ @match +https:\/\/intel\.ingress\.com\/\*$/m);
  assert.match(code, /^\/\/ ==\/UserScript==$/m);

  const { bootPlugins } = loadUserscript(code);
  assert.equal(bootPlugins.length, 1);
  assert.equal(bootPlugins[0].info.script.name, "test script");
};

before(packKit);
after(cleanup);

describe("new plugin", () => {
  let project;
  before(() => {
    project = newPlugin("new-plugin");
  });

  test("init creates the project files", () => {
    for (const file of [
      ".gitignore",
      "plugin.json",
      "readme.md",
      "src/Main.ts",
      "src/styles.css",
      "tsconfig.json",
    ]) {
      assert.ok(project.exists(file), `${file} is missing`);
    }
    assert.equal(project.readJSON("package.json").type, "module");
    assert.equal(project.readJSON("plugin.json").entry, "src/Main.ts");
  });

  test("build:dev creates a working userscript", () => {
    succeeded(project.ipk(["build:dev"]));
    checkUserscript(project.read(DEV_FILE));
  });

  test("build:prod creates a working userscript", () => {
    succeeded(project.ipk(["build:prod"]));
    const code = project.read(PROD_FILE);
    checkUserscript(code);
    assert.doesNotMatch(code, /console\.log/);
  });

  test("the generated source has no type errors", () => {
    const errors = project.typecheck();
    assert.deepEqual(errors.filter((line) => line.startsWith("src/")), []);
  });

  test("the generated source passes the generated ESLint config", () => {
    assert.equal(project.lint(), "");
  });
});

test("build:prod fails on type errors", () => {
  const project = newPlugin("prod-error");
  project.write("src/Main.ts", 'export const x: number = "text";\n');
  const { code, output } = project.ipk(["build:prod"]);
  assert.notEqual(code, 0);
  assert.match(output, /TS2322/);
});

test("a webpack.config.cjs with an object gets merged", () => {
  const project = newPlugin("config-object");
  project.write(
    "webpack.config.cjs",
    'module.exports = { output: { filename: "custom.user.js" } };\n',
  );
  succeeded(project.ipk(["build:dev"]));
  assert.ok(project.exists("dist/custom.user.js"));
});

test("init enables the changelog", () => {
  const project = newPlugin("changelog");
  assert.equal(project.readJSON("plugin.json").changelog, "changelog.md");
  assert.ok(project.exists("changelog.md"));
});

test("a second init keeps the other settings", () => {
  const project = newPlugin("second-init");
  const settings = { downloadURL: "https://example.com", icon: "icon.png" };
  project.writeJSON("plugin.json", {
    ...project.readJSON("plugin.json"),
    ...settings,
  });
  succeeded(project.init());
  const { downloadURL, icon } = project.readJSON("plugin.json");
  assert.deepEqual({ downloadURL, icon }, settings);
});

test("build:dev fails on type errors", () => {
  const project = newPlugin("dev-error");
  project.write("src/Main.ts", 'export const x: number = "text";\n');
  const { code, output } = project.ipk(["build:dev"]);
  assert.match(output, /TS2322/);
  assert.notEqual(code, 0);
});

test("a webpack config can be a function", () => {
  const project = newPlugin("config-function");
  project.write(
    "webpack.config.js",
    'export default (config) => { config.output.filename = "custom.user.js"; };\n',
  );
  succeeded(project.ipk(["build:dev"]));
  assert.ok(project.exists("dist/custom.user.js"));
});

test("a broken webpack config stops the build", () => {
  const project = newPlugin("config-broken");
  project.write("webpack.config.js", 'throw new Error("broken config");\n');
  const { code, output } = project.ipk(["build:prod"]);
  assert.match(output, /broken config/);
  assert.notEqual(code, 0);
});

test("a new plugin needs no migration", () => {
  const project = newPlugin("no-migration");
  const tsconfig = project.read("tsconfig.json");
  succeeded(project.ipk(["build:dev"]));
  assert.equal(project.read("tsconfig.json"), tsconfig);
});

test("migrate accepts comments in tsconfig.json", () => {
  const project = newPlugin("tsconfig-comments");
  const { fileversion, ...config } = project.readJSON("plugin.json");
  project.writeJSON("plugin.json", config);
  project.write(
    "tsconfig.json",
    '{\n  // comment\n  "compilerOptions": { "outDir": "out/", },\n}\n',
  );
  succeeded(project.ipk(["migrate"]));
  const { compilerOptions } = project.readJSON("tsconfig.json");
  assert.equal(compilerOptions.outDir, "out/");
  assert.equal(compilerOptions.target, "es2022");
});

test("init:linter installs the versions the kit is tested with", () => {
  const project = newPlugin("linter");
  const result = project.initLinter();
  succeeded(result);

  const [command, flag, ...packages] = result.calls.at(-1);
  assert.deepEqual([command, flag], ["add", "-D"]);

  const { devDependencies } = project.readJSON(
    "node_modules/iitcpluginkit/package.json",
  );
  const imports = [
    ...project.read("eslint.config.js").matchAll(/^import .* from "(.+)";$/gm),
  ].map((match) => match[1]);
  assert.ok(imports.length > 0);
  for (const name of imports) {
    assert.ok(devDependencies[name], `${name} is not a devDependency`);
    assert.ok(
      packages.includes(`${name}@${devDependencies[name]}`),
      `${name} is not installed: ${packages.join(" ")}`,
    );
  }
});

test("the project path can contain spaces", () => {
  const project = newPlugin("with some spaces");
  succeeded(project.ipk(["build:dev"]));
  checkUserscript(project.read(DEV_FILE));
});

test("the banner is on top of the userscript", () => {
  const project = newPlugin("banner");
  const config = project.readJSON("plugin.json");
  project.writeJSON("plugin.json", { ...config, banner: "// my banner" });
  succeeded(project.ipk(["build:prod"]));
  assert.match(project.read(PROD_FILE), /^\/\/ my banner\n\/\/ ==UserScript==/);
});

test("the fileserver has install links for desktop and android", async () => {
  const project = newPlugin("fileserver");
  succeeded(project.ipk(["build:dev"]));

  const port = 18_100;
  const server = await project.startServer(port);
  try {
    const getLink = async (userAgent) => {
      const response = await fetch(`http://localhost:${port}/`, {
        headers: { "user-agent": userAgent },
      });
      return /<a href='([^']+)'/.exec(await response.text())[1];
    };
    assert.equal(await getLink("Desktop"), "iitc_plugin_My_Test.dev.user.js");
    // the server does not support https
    assert.match(
      await getLink("Android"),
      /^intent:\/\/[^/]+:18100\/iitc_plugin_My_Test\.dev\.user\.js#Intent;scheme=http;/,
    );
  } finally {
    server.kill();
  }
});

test("all referenced type files exist", () => {
  const errors = newPlugin("type-files").typecheck();
  assert.deepEqual(errors.filter((line) => line.includes("TS6053")), []);
});

// "todo" tests may fail. Remove the flag together with the bugfix.
test("the type definitions have no errors", { todo: true }, () => {
  assert.equal(newPlugin("types").typecheck().length, 0);
});
