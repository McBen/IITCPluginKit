import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// has to be inside the repository: the kit finds its dependencies in our node_modules
const TEMP = path.join(ROOT, "test", ".tmp");
const KIT = path.join("node_modules", "iitcpluginkit");

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  if (result.error) throw result.error;
  return { code: result.status, output: result.stdout + result.stderr };
};

let tarball;

/** Pack the kit the same way as it gets published */
export const packKit = () => {
  fs.rmSync(TEMP, { recursive: true, force: true });
  fs.mkdirSync(TEMP, { recursive: true });

  // shell: npm is a .cmd file on windows
  const { code, output } = run(
    "npm pack --ignore-scripts --pack-destination test/.tmp",
    [],
    { cwd: ROOT, shell: true },
  );
  if (code !== 0) throw new Error(output);
  tarball = fs.readdirSync(TEMP).find((file) => file.endsWith(".tgz"));
};

export const cleanup = () =>
  fs.rmSync(TEMP, { recursive: true, force: true });

/** An empty plugin project with the kit installed */
export class Project {
  constructor(name) {
    this.directory = path.join(TEMP, name);
    fs.mkdirSync(this.path(KIT), { recursive: true });

    // relative paths: some "tar" versions treat "C:" as a hostname
    const { code, output } = run(
      "tar",
      ["-xzf", `../${tarball}`, "--strip-components=1", "-C", "node_modules/iitcpluginkit"],
      { cwd: this.directory },
    );
    if (code !== 0) throw new Error(output);

    // webpack: the launchers in .bin use relative paths on windows
    for (const folder of [".bin", "@types", "webpack"]) {
      fs.symlinkSync(
        path.join(ROOT, "node_modules", folder),
        this.path("node_modules", folder),
        "junction",
      );
    }
    this.writeJSON("package.json", { name: "my-plugin", version: "1.0.0" });
  }

  path(...parts) {
    return path.join(this.directory, ...parts);
  }

  exists(file) {
    return fs.existsSync(this.path(file));
  }

  read(file) {
    return fs.readFileSync(this.path(file), "utf8");
  }

  write(file, content) {
    fs.writeFileSync(this.path(file), content);
  }

  readJSON(file) {
    return JSON.parse(this.read(file));
  }

  writeJSON(file, content) {
    this.write(file, JSON.stringify(content, undefined, 2));
  }

  /** run "yarn ipk ..." */
  ipk(args, { nodeOptions = [], env = {} } = {}) {
    return run(
      process.execPath,
      [...nodeOptions, path.join(KIT, "dist", "ipk.js"), ...args],
      {
        cwd: this.directory,
        env: { ...process.env, npm_execpath: "yarn", ...env },
      },
    );
  }

  init() {
    // in order of the questions in src/cli/UserOptions.ts
    const answers = [
      "My Test", // name
      "Misc", // category
      "a description",
      "me", // author
      true, // css
      true, // git tags
      true, // changelog
      true, // readme
      false, // eslint (would download packages)
      "Main.ts",
    ];
    const preload = path.join(ROOT, "test", "answer-prompts.js");
    return this.ipk(["init"], {
      nodeOptions: ["--import", pathToFileURL(preload).href],
      env: { IPK_ANSWERS: JSON.stringify(answers) },
    });
  }

  /** @returns {string} the reported problems, empty if there are none */
  lint() {
    fs.copyFileSync(
      path.join(ROOT, "templates", "eslint.config.js"),
      this.path("eslint.config.js"),
    );
    const eslint = path.join(ROOT, "node_modules", "eslint", "bin", "eslint.js");
    return run(process.execPath, [eslint, "src"], { cwd: this.directory })
      .output;
  }

  /**
   * run "yarn ipk init:linter" without downloading anything
   * @returns the result and the arguments of all yarn calls
   */
  initLinter() {
    const bin = this.path("fake-bin");
    const log = this.path("yarn-calls.txt");
    fs.mkdirSync(bin);
    const script = path.join(bin, "yarn.cjs");
    fs.writeFileSync(
      script,
      `require("node:fs").appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + "\\n");`,
    );
    fs.writeFileSync(
      path.join(bin, "yarn"),
      `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`,
      { mode: 0o755 },
    );
    fs.writeFileSync(
      path.join(bin, "yarn.cmd"),
      `@"${process.execPath}" "${script}" %*\r\n`,
    );

    // windows: the name of the variable is "Path"
    const pathName =
      Object.keys(process.env).find((name) => name.toUpperCase() === "PATH") ??
      "PATH";
    const result = this.ipk(["init:linter"], {
      env: { [pathName]: bin + path.delimiter + process.env[pathName] },
    });
    const calls = fs.readFileSync(log, "utf8").trim().split("\n");
    return { ...result, calls: calls.map((line) => JSON.parse(line)) };
  }

  /** run "yarn start", the caller has to kill the returned process */
  async startServer(port) {
    const server = spawn(
      process.execPath,
      [path.join(KIT, "config", "fileserver.js"), "-p", String(port)],
      { cwd: this.directory, stdio: ["ignore", "pipe", "inherit"] },
    );
    await once(server.stdout, "data");
    return server;
  }

  /** @returns {string[]} the reported type errors */
  typecheck() {
    const tsc = path.join(ROOT, "node_modules", "typescript", "bin", "tsc");
    const { output } = run(
      process.execPath,
      [tsc, "--noEmit", "--pretty", "false"],
      { cwd: this.directory },
    );
    return output.split(/\r?\n/).filter((line) => line.includes("error TS"));
  }
}
