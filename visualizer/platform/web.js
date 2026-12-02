"use strict";

(function ()
{
    function pickFiles(accept, multiple)
    {
        return new Promise(resolve =>
        {
            const input = document.createElement("input");

            input.type     = "file";
            input.accept   = accept;
            input.multiple = multiple;
            input.addEventListener("change", () => resolve(Array.from(input.files ?? [])));
            input.addEventListener("cancel", () => resolve([]));
            input.click();
        });
    }

    function readText(file)
    {
        return file.text();
    }

    function hasExtension(file, extension)
    {
        return file.name.toLowerCase().endsWith(extension);
    }

    function download(name, text)
    {
        const url  = URL.createObjectURL(new Blob([text], { type: "application/octet-stream" }));
        const link = document.createElement("a");

        link.href     = url;
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return Promise.resolve(true);
    }

    // Если хранилище браузера закрыто, работаем без сессии
    const storage = {
        get(key)
        {
            let value = null;

            try
            {
                value = localStorage.getItem(key);
            }
            catch (error)
            {
                value = null;
            }
            return Promise.resolve(value);
        },
        set(key, value)
        {
            try
            {
                localStorage.setItem(key, value);
            }
            catch (error)
            {
            }
            return Promise.resolve();
        }
    };

    async function loadJsonFiles(files)
    {
        const json   = files.find(file => hasExtension(file, ".json"));
        const source = files.find(file => hasExtension(file, ".c"));
        let   loaded = null;

        if (json !== undefined)
        {
            loaded = {
                path:        null,
                displayName: source !== undefined ? source.name : json.name,
                code:        source !== undefined ? await readText(source) : null,
                jsonText:    await readText(json),
                stderr:      "",
                exitCode:    null,
                problem:     null
            };
        }
        return loaded;
    }

    async function pickJson()
    {
        return loadJsonFiles(await pickFiles(".json,.c", true));
    }

    globalThis.FlowWeb = { pickFiles, readText, hasExtension, download, storage, loadJsonFiles, pickJson };
})();
