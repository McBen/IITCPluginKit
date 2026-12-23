/*
*   Usage example:

    import * as Plugin from "../plugin";

    class myPlugin implements Plugin.Class {
        init() {
            console.log("Hello World!");
        }
    }

    Plugin.Register(new myPlugin(), "myPlugin");
*/
/* eslint-disable prefer-arrow-functions/prefer-arrow-functions, unicorn/no-global-object-property-assignment, @typescript-eslint/no-unsafe-call */
import "../types/index.d.ts";

export interface PluginInfo {
    script: {
        version: string,
        name: string
    };
}

export interface Class {
    init(): void;
}


export function Register(plugin: Class, name: string) {

    const setup = () => {
        window.plugin[name] = plugin;
        window.plugin[name].init();
    };

    setup.info = SCRIPT_INFO;

    if (!window.bootPlugins) { window.bootPlugins = []; }
    window.bootPlugins.push(setup);

    if (window.iitcLoaded) {
        setup();
    }
}
