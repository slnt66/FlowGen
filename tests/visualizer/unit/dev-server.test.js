"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const fs     = require("node:fs");
const os     = require("node:os");
const path   = require("node:path");

const devServer = require("../../../visualizer/tools/dev-server.js");
require("./app-fixtures.js");

const STUB   = [process.execPath, path.join(__dirname, "flowgen-stub.js")];
const IR_DIR = path.join(__dirname, "../integration");

async function withServer(options, body)
{
    const { server, port } = await devServer.start({ port: 0, ...options });

    try
    {
        await body(`http://127.0.0.1:${port}`, server);
    }
    finally
    {
        server.close();
    }
}

function run(base, name, code)
{
    return fetch(`${base}/api/run`, { method: "POST", body: JSON.stringify({ name, code }) });
}

test("сервер слушает только 127.0.0.1; ping и версия правил", async () =>
{
    await withServer({ flowgen: STUB }, async (base, server) =>
    {
        assert.strictEqual(server.address().address, "127.0.0.1");
        assert.deepStrictEqual(await (await fetch(`${base}/api/ping`)).json(), { flowgen: true });
        assert.ok(Number.isFinite((await (await fetch(`${base}/api/rules-version`)).json()).version));
    });
});

test("файлы визуализатора: правила отдаются и галерея отключена; выход за каталог — 404", async () =>
{
    await withServer({ flowgen: STUB }, async base =>
    {
        const rules = await fetch(`${base}/rules.js`);

        assert.strictEqual(rules.status, 200);
        assert.match(rules.headers.get("content-type"), /text\/javascript/);
        assert.strictEqual((await fetch(`${base}/tools/gallery.html`)).status, 404);
        assert.strictEqual((await fetch(`${base}/api/gallery`)).status, 404);
        assert.strictEqual((await fetch(`${base}/%2e%2e/Makefile`)).status, 404);
        assert.strictEqual((await fetch(`${base}/..%2f..%2fMakefile`)).status, 404);
        assert.strictEqual((await fetch(`${base}/нет-такого.js`)).status, 404);
    });
});

test("запуск ядра: JSON, код 1, в сообщениях — настоящее имя файла; результат открывается программой", async () =>
{
    await withServer({ flowgen: STUB }, async base =>
    {
        const loaded = await (await run(base, "C:/папка с пробелом/sum.c", "int main(void) { return 0; }")).json();
        const state  = globalThis.FlowActions.openDocument(globalThis.FlowActions.initial(),
                                                           { ...loaded, displayName: "sum.c", code: "…" });

        assert.deepStrictEqual([loaded.exitCode, loaded.problem], [1, null]);
        assert.strictEqual(loaded.jsonText, fs.readFileSync(path.join(IR_DIR, "sum.json"), "utf8"));
        assert.match(loaded.stderr, /^sum\.c:13: ошибка в функции find/);
        assert.match(loaded.stderr, /\nsum\.c: схем построено/);
        assert.deepStrictEqual(state.notices[0], { level: "error", line: 13,
                                                   text: "ошибка в функции find: конструкция 'do-while' пока не поддерживается" });
    });
});

// Проверяем относительный путь к ядру как в make dev
test("путь к ядру относительно текущего каталога (как передаёт make dev) — ядро находится", async t =>
{
    const dir  = fs.mkdtempSync(path.join(os.tmpdir(), "flowgen-rel-"));
    const link = path.join(dir, path.basename(process.execPath));
    const back = process.cwd();
    let   made = true;

    try
    {
        fs.linkSync(process.execPath, link);
    }
    catch (error)
    {
        made = false;
    }
    if (!made)
        t.skip("не удалось создать ссылку на node во временном каталоге");
    else
    {
        process.chdir(dir);
        try
        {
            await withServer({ flowgen: [`.${path.sep}${path.basename(link)}`, STUB[1]] }, async base =>
            {
                const loaded = await (await run(base, "sum.c", "int main(void) { return 0; }")).json();

                assert.deepStrictEqual([loaded.exitCode, loaded.problem], [1, null]);
            });
        }
        finally
        {
            process.chdir(back);
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
});

test("на месте библиотеки Neutralino — пустой скрипт: страница подключает её всегда", async () =>
{
    await withServer({}, async base =>
    {
        const response = await fetch(`${base}/js/neutralino.js`);

        assert.strictEqual(response.status, 200);
        assert.match(response.headers.get("content-type"), /javascript/);
        assert.match(await response.text(), /^\/\/ Режим разработки/);
    });
});

test("ошибка файла (код 2): JSON нет, причина — текст ядра", async () =>
{
    await withServer({ flowgen: STUB }, async base =>
    {
        const loaded = await (await run(base, "bad.c", "BROKEN @")).json();

        assert.deepStrictEqual(loaded, { jsonText: "", stderr: "bad.c:1: недопустимый символ '@'\n", exitCode: 2,
                                         problem: "bad.c:1: недопустимый символ '@'" });
    });
});

test("ядро не найдено — понятная причина; неверный запрос — 400", async () =>
{
    await withServer({ flowgen: [path.join(__dirname, "нет-такого-flowgen")] }, async base =>
    {
        const loaded = await (await run(base, "sum.c", "int x;")).json();
        const bad    = await fetch(`${base}/api/run`, { method: "POST", body: "{" });
        const empty  = await fetch(`${base}/api/run`, { method: "POST", body: "{}" });

        assert.match(loaded.problem, /^не найден flowgen .*: соберите его командой make$/);
        assert.strictEqual(loaded.exitCode, null);
        assert.deepStrictEqual([bad.status, empty.status], [400, 400]);
        assert.strictEqual((await fetch(`${base}/api/run`)).status, 404, "GET /api/run — не страница");
    });
});

test("замена временного имени: только в начале строки перед двоеточием", () =>
{
    assert.strictEqual(devServer.realNames("input.c:3: x\ninput.c: итог\nв input.c: y", "a.c"),
                       "a.c:3: x\na.c: итог\nв input.c: y");
});
