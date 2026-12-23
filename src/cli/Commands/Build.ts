import { isCurrentVersion } from "../ConfigFiles/Plugin";
import { getIPKFolder, runScript } from "../Run";
import { migrate } from "./Migrate";


/** webpack already printed the error: no stack dump, but report the failure to the caller */
const buildFailed = (): void => {
    process.exitCode = 1;
};


export const commandBuildDEV = (argv: any): void => {

    if (!isCurrentVersion()) migrate();

    const myargs = ["webpack", "--config", getIPKFolder() + "/config/webpack.dev.js"];
    if (argv.watch) myargs.push("--watch");
    void runScript(myargs).catch(buildFailed);
};


export const commandBuildPROD = (argv: any): void => {
    if (!isCurrentVersion()) migrate();

    const myargs = ["webpack", "--config", getIPKFolder() + "/config/webpack.prod.js"];
    if (argv.watch) myargs.push("--watch");
    void runScript(myargs).catch(buildFailed);
};
