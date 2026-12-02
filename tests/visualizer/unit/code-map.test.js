"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const { sumFunction, irText } = require("./app-fixtures.js");

const { blockForLine, linesForBlock, nodeAt } = globalThis.FlowCodeMap;

test("sum.c: строка → блок", () =>
{
    const fn = sumFunction();

    assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(line => blockForLine(fn, line)), [
        null, "start", "body/0", "body/1", "body/1/body/0", "body/1/body/0/then/0",
        "body/1/body/0", "body/1", "body/2", "end", "end", null
    ]);
});

test("sum.c: блок → строки (у if и for — вся конструкция)", () =>
{
    const fn = sumFunction();

    assert.deepStrictEqual(["start", "body/0", "body/1", "body/1/body/0", "body/2", "end"].map(id => linesForBlock(fn, id)), [
        { from: 1, to: 1 }, { from: 2, to: 2 }, { from: 3, to: 7 }, { from: 4, to: 6 }, { from: 8, to: 8 },
        { from: 9, to: 10 }
    ]);
});

test("многострочный оператор подсвечивается целиком; любая его строка выбирает его", () =>
{
    const fn = globalThis.FlowIr.read(irText("lab_05alt.json")).doc.functions[3].fn;
    const id = blockForLine(fn, 91);

    assert.deepStrictEqual(linesForBlock(fn, id), { from: 91, to: 93 });
    assert.strictEqual(blockForLine(fn, 92), id);
    assert.strictEqual(blockForLine(fn, 93), id);
});

test("на строке начинаются несколько узлов — выбирается внешний", () =>
{
    const fn = globalThis.FlowIr.read(irText("lab_05alt.json")).doc.functions[4].fn;

    assert.strictEqual(blockForLine(fn, 115), "body/3");
});

test("без end_line (версия 1) — первая строка; у конца функции без строк — null", () =>
{
    const fn = { name: "f", signature: "void f(void)", line: 1, status: "ok", return: null,
                 body: [{ kind: "process", line: 2, text: "x = 1;" }] };

    assert.deepStrictEqual(linesForBlock(fn, "body/0"), { from: 2, to: 2 });
    assert.strictEqual(linesForBlock(fn, "end"), null);
    assert.strictEqual(blockForLine(fn, 3), null);
});

test("nodeAt: неверные и несуществующие id", () =>
{
    const fn = sumFunction();

    assert.strictEqual(nodeAt(fn, "body/1/body/0/then/0").text, "s += i;");
    ["body/1/body/0/else/0", "body/9", "body/", "body/-1", "body/1x", "x/0", "body/1/then/0", "start", "end", 5, null]
        .forEach(id => assert.strictEqual(nodeAt(fn, id), null, String(id)));
});

test("вложенное неизвестного вида не ищется", () =>
{
    const fn = globalThis.FlowIr.read(irText("08-unknown-kind.json")).doc.functions[0].fn;

    assert.strictEqual(blockForLine(fn, 5), "body/2");
    assert.strictEqual(nodeAt(fn, "body/2/body/0"), null);
});
