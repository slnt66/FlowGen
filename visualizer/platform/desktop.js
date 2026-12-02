// Адаптер назван desktop, чтобы не перехватить токен библиотеки Neutralino
"use strict";

(function ()
{
    const FILTERS = {
        c:    [{ name: "Код на C", extensions: ["c"] }],
        json: [{ name: "JSON flowgen и код на C", extensions: ["json", "c"] }],
        svg:  [{ name: "Рисунок SVG", extensions: ["svg"] }],
        tex:  [{ name: "Документ LaTeX", extensions: ["tex"] }]
    };

    let corePath  = null;
    let connected = false;

    const api = () => globalThis.Neutralino;

    function baseName(path)
    {
        return path.split(/[\\/]/).pop();
    }

    function extension(name)
    {
        const dot = name.lastIndexOf(".");

        return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
    }

    // Заменяем символы, которые нельзя использовать в ключе хранилища
    function storageKey(key)
    {
        return key.replace(/[^A-Za-z0-9_-]/g, "_");
    }

    const storage = {
        async get(key)
        {
            let value = null;

            try
            {
                value = await api().storage.getData(storageKey(key));
            }
            catch (error)
            {
                value = null;
            }
            return value;
        },
        async set(key, value)
        {
            try
            {
                await api().storage.setData(storageKey(key), value);
            }
            catch (error)
            {
            }
        }
    };

    async function exists(path)
    {
        let found = true;

        try
        {
            await api().filesystem.getStats(path);
        }
        catch (error)
        {
            found = false;
        }
        return found;
    }

    async function runCore(name, code)
    {
        const N   = api();
        let   run = { exitCode: null, failure: `не найден flowgen.exe рядом с приложением (${corePath})` };

        if (await exists(corePath))
        {
            const temp = await N.os.getPath("temp");
            const dir  = `${temp}/flowgen-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

            try
            {
                await N.filesystem.createDirectory(dir);
                await N.filesystem.writeFile(`${dir}/input.c`, code);
                const result = await N.os.execCommand(`"${corePath}" input.c -o -`, { cwd: dir });

                run = { exitCode: result.exitCode, stdout: result.stdOut, stderr: result.stdErr };
            }
            catch (error)
            {
                run = { exitCode: null, failure: `flowgen не запустился: ${error.message ?? error.code ?? error}` };
            }
            try
            {
                await N.filesystem.remove(dir);
            }
            catch (error)
            {
            }
        }
        return FlowCoreResult.fromRun(run, name);
    }

    async function loadPath(path)
    {
        const name   = baseName(path);
        let   loaded = { path, displayName: name, code: null, jsonText: "", stderr: "", exitCode: null, problem: null };

        try
        {
            loaded.code = await api().filesystem.readFile(path);
        }
        catch (error)
        {
            loaded.problem = `файл не читается: ${path}`;
        }
        if (loaded.problem === null)
            loaded = { ...loaded, ...(await runCore(name, loaded.code)) };
        return loaded;
    }

    async function pickSource()
    {
        const paths = await api().os.showOpenDialog("Выберите файл .c", { filters: FILTERS.c });

        return paths.length > 0 ? loadPath(paths[0]) : null;
    }

    async function pickJson()
    {
        const N     = api();
        const paths = await N.os.showOpenDialog("Выберите JSON (и, по желанию, файл .c)",
                                                { filters: FILTERS.json, multiSelections: true });
        const json  = paths.find(path => extension(path) === "json");
        const code  = paths.find(path => extension(path) === "c");
        let   loaded = null;

        if (json !== undefined)
        {
            loaded = { path: null, displayName: baseName(code ?? json), code: null, jsonText: "", stderr: "",
                       exitCode: null, problem: null };
            try
            {
                loaded.jsonText = await N.filesystem.readFile(json);
                loaded.code = code !== undefined ? await N.filesystem.readFile(code) : null;
            }
            catch (error)
            {
                loaded.problem = "файл не читается";
            }
        }
        return loaded;
    }

    async function loadDropped(files)
    {
        const source = files.find(file => extension(file.name) === "c");
        const json   = files.find(file => extension(file.name) === "json");
        let   loaded = null;

        if (json !== undefined)
            loaded = await FlowWeb.loadJsonFiles(files);
        else if (source !== undefined)
        {
            const code = await source.text();

            loaded = { path: null, displayName: source.name, code, ...(await runCore(source.name, code)) };
        }
        return loaded;
    }

    async function reload(file)
    {
        return file !== null && typeof file.path === "string" ? loadPath(file.path) : pickSource();
    }

    async function saveFile(suggestedName, text)
    {
        const N    = api();
        const path = await N.os.showSaveDialog("Сохранить", { defaultPath: suggestedName,
                                                              filters: FILTERS[extension(suggestedName)] ?? [] });
        let   saved = false;

        if (typeof path === "string" && path !== "")
        {
            await N.filesystem.writeFile(path, text);
            saved = true;
        }
        return saved;
    }

    function harden()
    {
        document.addEventListener("contextmenu", event =>
        {
            if (event.target.closest("input, textarea") === null)
                event.preventDefault();
        });
        document.addEventListener("keydown", event =>
        {
            const key = event.key.toLowerCase();

            if (key === "f5" || ((event.ctrlKey || event.metaKey) && key === "r"))
                event.preventDefault();
        });
    }

    // Сохраняем сессию перед выходом из приложения
    function onClose(handler)
    {
        api().events.on("windowClose", async () =>
        {
            try
            {
                await handler();
            }
            finally
            {
                api().app.exit();
            }
        });
    }

    // Подключаем Neutralino до первого запроса к его API
    function connect()
    {
        if (!connected && typeof globalThis.Neutralino !== "undefined")
        {
            globalThis.Neutralino.init();
            connected = true;
        }
    }

    async function init()
    {
        const N = api();

        connect();
        const name     = globalThis.NL_OS === "Windows" ? "flowgen.exe" : "flowgen";
        const relative = `${globalThis.NL_PATH}/${name}`;

        try
        {
            corePath = await N.filesystem.getAbsolutePath(relative);
        }
        catch (error)
        {
            // Ядро запускается из временного каталога и требует полный путь
            corePath = /^([A-Za-z]:|[\\/])/.test(globalThis.NL_PATH) ? relative : `${globalThis.NL_CWD}/${relative}`;
        }
        if (typeof document !== "undefined")
            harden();
    }

    globalThis.FlowPlatformNeutralino = {
        name: "neutralino", canRunCore: true, init, onClose,
        pickSource, pickJson, loadDropped, reload, saveFile, storage
    };
})();
