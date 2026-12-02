"use strict";

(function ()
{
    function realNames(stderr, name)
    {
        return stderr.replace(/(^|\r?\n)input\.c(?=:)/g, `$1${name}`);
    }

    function fromRun(run, name)
    {
        const messages = realNames(run.stderr ?? "", name);
        const exitCode = Number.isInteger(run.exitCode) ? run.exitCode : null;
        let   problem  = null;

        if (exitCode === null)
            problem = run.failure ?? "flowgen не запустился";
        else if (exitCode > 1)
            problem = messages.trim() || `flowgen завершился с кодом ${exitCode}`;
        return { jsonText: exitCode !== null && exitCode <= 1 ? run.stdout ?? "" : "", stderr: messages,
                 exitCode, problem };
    }

    globalThis.FlowCoreResult = { realNames, fromRun };
})();
