import { spawn } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

/**
 * trying to keep all the os and npm/yarn specific code in one place
 */

/**
 * Gets relative folder path where the iitcpluginkit package is located.
 * @returns The directory path of the iitcpluginkit package.
 */
export const getIPKFolder = (): string => {
    const packageFile = fileURLToPath(import.meta.resolve("iitcpluginkit/package.json"));
    return path.relative(process.cwd(), path.dirname(packageFile));
}

export const getIPKFolderAbsolute = (): string => {
    const rootdir = import.meta.resolve(`iitcpluginkit/package.json`);
    return path.dirname(rootdir);
}



/**
 * Runs a script using npm_execpath with the provided arguments.
 * @param args - Array of string arguments to pass to the script.
 * @returns A promise that resolves to the exit code (0 for success).
 * @throws Error if the command fails (non-zero exit code).
 */
export const runScript = async (args: string[]): Promise<number> => {
    return runNpmCommand(["run", ...args]);
}

export const addPackage = async (packages: string[], isDevelopment: boolean = false): Promise<number> => {
    if (isYARN()) {
        return runNpmCommand([isDevelopment ? "add -D" : "add", ...packages]);
    }
    if (isNPM()) {
        return runNpmCommand([isDevelopment ? "install -D" : "install", ...packages]);
    }
    throw new Error("Unsupported package manager. Only npm and yarn are supported.");
}


export const removePackage = async (packages: string[]): Promise<number> => {
    if (isYARN()) {
        return runNpmCommand(["remove", ...packages]);
    }
    if (isNPM()) {
        return runNpmCommand(["uninstall", ...packages]);
    }
    throw new Error("Unsupported package manager. Only npm and yarn are supported.");
}


const runNpmCommand = async (args: string[]): Promise<number> => {
    return new Promise((resolve, reject) => {
        const commandLine = [isYARN() ? "yarn" : "npm", ...args].join(" ");
        const proc = spawn(commandLine, { stdio: "inherit", shell: true });
        proc.on("close", code => {
            if (code === 0) {
                resolve(code)
            } else {
                reject(new Error(`command failed ${commandLine}`));
            }
        });
    });
}


const isNPM = (): boolean => {
    return process.env.npm_execpath?.includes('npm') ?? false;
}

const isYARN = (): boolean => {
    return process.env.npm_execpath?.includes('yarn') ?? false;
}