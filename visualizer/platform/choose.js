"use strict";

(function ()
{
    async function serverAnswers()
    {
        let answers = false;

        try
        {
            answers = (await fetch("/api/ping")).ok;
        }
        catch (error)
        {
            answers = false;
        }
        return answers;
    }

    async function choose()
    {
        let platform = globalThis.FlowPlatformManual;

        if (typeof globalThis.Neutralino !== "undefined" && globalThis.FlowPlatformNeutralino !== undefined)
        {
            await globalThis.FlowPlatformNeutralino.init();
            platform = globalThis.FlowPlatformNeutralino;
        }
        else if (location.protocol.startsWith("http") && await serverAnswers())
            platform = globalThis.FlowPlatformDev;
        return platform;
    }

    globalThis.FlowPlatform = { choose };
})();
