"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const { sumLoaded, irText } = require("./app-fixtures.js");

const { fromLoaded, noticesFromStderr, functionAtLine } = globalThis.FlowDocument;

test("открытие sum.c: файл и сообщения ядра", () =>
{
    const opened = fromLoaded(sumLoaded());

    assert.strictEqual(opened.problem, null);
    assert.deepStrictEqual([opened.file.path, opened.file.displayName, opened.file.exitCode], ["C:/work/sum.c", "sum.c", 1]);
    assert.deepStrictEqual(opened.file.ir.functions.map(e => e.state), ["ok", "error"]);
    assert.deepStrictEqual(opened.notices, [
        { level: "error", text: "ошибка в функции find: конструкция 'do-while' пока не поддерживается", line: 13 },
        { level: "info", text: "sum.c: схем построено: 1 из 2, предупреждений: 0 → stdout" }
    ]);
});

test("stderr: предупреждение со строкой, строки без номера, пустой и отсутствующий stderr", () =>
{
    assert.deepStrictEqual(noticesFromStderr("a.c:7: предупреждение в функции f: тип не распознан\r\nещё 3 предупреждений не показано\n"), [
        { level: "warning", text: "предупреждение в функции f: тип не распознан", line: 7 },
        { level: "info", text: "ещё 3 предупреждений не показано" }
    ]);
    assert.deepStrictEqual(noticesFromStderr(""), []);
    assert.deepStrictEqual(noticesFromStderr(undefined), []);
});

test("ядро не запустилось или JSON не читается — файла нет, есть причина", () =>
{
    const failed = fromLoaded({ ...sumLoaded(), problem: "не найден flowgen.exe" });
    const broken = fromLoaded({ ...sumLoaded(), jsonText: "{" });

    assert.deepStrictEqual([failed.file, failed.problem], [null, "не найден flowgen.exe"]);
    assert.deepStrictEqual([broken.file, broken.problem], [null, "файл не является JSON: повреждён или это не результат flowgen"]);
});

test("резервный режим: без кода и без stderr", () =>
{
    const opened = fromLoaded({ displayName: "sum.json", jsonText: irText("sum.json") });

    assert.strictEqual(opened.problem, null);
    assert.deepStrictEqual([opened.file.code, opened.file.path, opened.file.stderr], [null, null, ""]);
    assert.deepStrictEqual(opened.notices, []);
});

test("функция по строке кода: тело, функция с ошибкой (до следующей), вне функций", () =>
{
    const ir = fromLoaded(sumLoaded()).file.ir;

    assert.deepStrictEqual([0, 1, 5, 10, 11, 12, 13, 40].map(line => functionAtLine(ir, line)), [-1, 0, 0, 0, -1, 1, 1, 1]);
});

test("повреждённая функция без строки не сбивает номера", () =>
{
    const ir = globalThis.FlowIr.read(irText("broken-structure.json")).doc;

    assert.strictEqual(functionAtLine(ir, 15), 4);
    assert.strictEqual(functionAtLine(ir, 18), 6);
    assert.strictEqual(ir.functions[functionAtLine(ir, 45)].name, "good_after");
});
