"use strict";

const fs       = require("node:fs");
const os       = require("node:os");
const path     = require("node:path");
const http     = require("node:http");
const { execFile } = require("node:child_process");

require(path.join(__dirname, "..", "platform", "core-result.js"));

const ROOT        = path.join(__dirname, "..", "..");
const STATIC_DIR  = path.join(ROOT, "visualizer");
const RULES_FILE  = path.join(STATIC_DIR, "rules.js");
const BODY_MAX    = 4 * 1024 * 1024;
const CORE_TIMEOUT_MS = 20000;
const DEFAULT_PORT = 8137;

const TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png"
};

function defaultFlowgen()
{
    return [path.join(ROOT, "build", process.platform === "win32" ? "flowgen.exe" : "flowgen")];
}

function send(response, status, type, body)
{
    response.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
    response.end(body);
}

function sendJson(response, status, data)
{
    send(response, status, TYPES[".json"], JSON.stringify(data));
}

// Разрешаем читать файлы только внутри каталога визуализатора
function staticFile(dir, urlPath)
{
    const relative = decodeURIComponent(urlPath).replace(/^\/+/, "");
    const full     = path.resolve(dir, relative === "" ? "index.html" : relative);
    const inside   = full === dir || full.startsWith(dir + path.sep);

    return inside && fs.existsSync(full) && fs.statSync(full).isFile() ? full : null;
}

function readBody(request)
{
    return new Promise((resolve, reject) =>
    {
        const chunks = [];
        let   size   = 0;

        request.on("data", chunk =>
        {
            size += chunk.length;
            if (size > BODY_MAX)
                reject(new Error("слишком большой файл"));
            else
                chunks.push(chunk);
        });
        request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        request.on("error", reject);
    });
}

const realNames = globalThis.FlowCoreResult.realNames;

function runCore(flowgen, name, code)
{
    return new Promise(resolve =>
    {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flowgen-dev-"));

        fs.writeFileSync(path.join(dir, "input.c"), code);
        execFile(flowgen[0], [...flowgen.slice(1), "input.c", "-o", "-"],
                 { cwd: dir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: CORE_TIMEOUT_MS },
                 (error, stdout, stderr) =>
                 {
                     const exitCode = error === null ? 0 : (Number.isInteger(error.code) ? error.code : null);
                     const failure  = error !== null && error.code === "ENOENT"
                                      ? `не найден flowgen (${flowgen[0]}): соберите его командой make`
                                      : `flowgen не запустился: ${error?.message}`;

                     fs.rmSync(dir, { recursive: true, force: true });
                     resolve(globalThis.FlowCoreResult.fromRun({ exitCode, stdout, stderr, failure }, name));
                 });
    });
}

async function handleRun(request, response, options)
{
    try
    {
        const body = JSON.parse(await readBody(request));

        if (typeof body.name !== "string" || typeof body.code !== "string")
            sendJson(response, 400, { problem: "нужны name и code" });
        else
            sendJson(response, 200, await runCore(options.flowgen, path.basename(body.name), body.code));
    }
    catch (error)
    {
        sendJson(response, 400, { problem: error.message });
    }
}

function createHandler(options)
{
    return (request, response) =>
    {
        const url = new URL(request.url, "http://127.0.0.1");

        if (request.method === "POST" && url.pathname === "/api/run")
            handleRun(request, response, options);
        else if (request.method !== "GET")
            sendJson(response, 405, { problem: "метод не поддерживается" });
        else if (url.pathname === "/api/ping")
            sendJson(response, 200, { flowgen: true });
        else if (url.pathname === "/api/rules-version")
            sendJson(response, 200, { version: fs.statSync(RULES_FILE).mtimeMs });
        else if (url.pathname === "/js/neutralino.js")
            send(response, 200, TYPES[".js"], "// Режим разработки: Neutralino нет, страница работает без него.\n");
        else
        {
            const file = staticFile(STATIC_DIR, url.pathname);

            if (file === null)
                send(response, 404, TYPES[".html"], "<!doctype html><meta charset=utf-8><p>Нет такой страницы.</p>");
            else
                send(response, 200, TYPES[path.extname(file)] ?? "application/octet-stream", fs.readFileSync(file));
        }
    };
}

function start(options)
{
    const given    = { port: DEFAULT_PORT, flowgen: defaultFlowgen(), ...options };
    // Ядро запускается из временного каталога и требует полный путь
    const settings = { ...given, flowgen: [path.resolve(given.flowgen[0]), ...given.flowgen.slice(1)] };
    const server   = http.createServer(createHandler(settings));

    return new Promise((resolve, reject) =>
    {
        server.on("error", reject);
        server.listen(settings.port, "127.0.0.1", () => resolve({ server, port: server.address().port }));
    });
}

function parseArgs(args)
{
    const options = {};
    let   i       = 0;

    while (i < args.length)
    {
        if (args[i] === "--port" && i + 1 < args.length)
            options.port = Number(args[i + 1]);
        else if (args[i] === "--flowgen" && i + 1 < args.length)
            options.flowgen = [args[i + 1]];
        i += 2;
    }
    return options;
}

if (require.main === module)
{
    start(parseArgs(process.argv.slice(2)))
        .then(({ port }) =>
        {
            console.log(`Сервер разработки: http://127.0.0.1:${port}/`);
            console.log("Остановка — Ctrl+C.");
        })
        .catch(error =>
        {
            console.error(`dev-server: не удалось запустить (${error.code ?? error.message})`);
            process.exitCode = 2;
        });
}

module.exports = { start, runCore, realNames };
