"use strict";

(function ()
{
    async function runOnServer(name, code)
    {
        let loaded = { path: null, displayName: name, code, jsonText: "", stderr: "", exitCode: null, problem: null };

        try
        {
            const response = await fetch("/api/run", { method: "POST", headers: { "Content-Type": "application/json" },
                                                       body: JSON.stringify({ name, code }) });
            const result   = await response.json();

            loaded = { ...loaded, ...result, problem: result.problem ?? null };
        }
        catch (error)
        {
            loaded.problem = "сервер разработки не отвечает — запустите make dev";
        }
        return loaded;
    }

    async function loadFile(file)
    {
        return runOnServer(file.name, await FlowWeb.readText(file));
    }

    async function pickSource()
    {
        const files = await FlowWeb.pickFiles(".c", false);

        return files.length > 0 ? loadFile(files[0]) : null;
    }

    async function loadDropped(files)
    {
        const source = files.find(file => FlowWeb.hasExtension(file, ".c"));
        const json   = files.find(file => FlowWeb.hasExtension(file, ".json"));
        let   loaded = null;

        if (json !== undefined)
            loaded = await FlowWeb.loadJsonFiles(files);
        else if (source !== undefined)
            loaded = await loadFile(source);
        return loaded;
    }

    // Для обновления в браузере нужно выбрать файл заново
    async function reload()
    {
        return pickSource();
    }

    globalThis.FlowPlatformDev = {
        name: "dev", canRunCore: true, pickSource, pickJson: FlowWeb.pickJson, loadDropped, reload,
        saveFile: FlowWeb.download, storage: FlowWeb.storage
    };
})();
