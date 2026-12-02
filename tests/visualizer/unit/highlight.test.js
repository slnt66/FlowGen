"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const path   = require("node:path");

require(path.join(__dirname, "../../../visualizer/ui/highlight.js"));

const H = globalThis.FlowHighlight;

function marked(line)
{
    return line.filter(piece => piece.type !== "plain").map(piece => `${piece.type}:${piece.text}`);
}

test("ключевые слова, типы, функции и числа", () =>
{
    const [line] = H.lines("int sum(int n) { return n * 2.5e3; }");

    assert.deepStrictEqual(marked(line), ["type:int", "function:sum", "type:int", "keyword:return", "number:2.5e3"]);
});

test("for и if — ключевые слова, а не функции", () =>
{
    assert.deepStrictEqual(marked(H.lines("for (i = 0; i < 10; i++) if (x) f (y);")[0]),
                           ["keyword:for", "number:0", "number:10", "keyword:if", "function:f"]);
});

test("строка и символ: комментарий и кавычка внутри не ломают раскраску", () =>
{
    const [line] = H.lines("printf(\"a // \\\" b\", 'x', '\\'');");

    assert.deepStrictEqual(marked(line), ["function:printf", "string:\"a // \\\" b\"", "string:'x'", "string:'\\''"]);
});

test("блочный комментарий на нескольких строках раскрашен в каждой", () =>
{
    const lines = H.lines("a = 1; /* начало\nсередина\nконец */ b = 2;");

    assert.strictEqual(lines.length, 3);
    assert.deepStrictEqual(marked(lines[1]), ["comment:середина"]);
    assert.deepStrictEqual(marked(lines[2]), ["comment:конец */", "number:2"]);
});

test("незакрытый комментарий и незакрытая строка не теряют текст", () =>
{
    const lines = H.lines("x = \"abc\n/* хвост");

    assert.deepStrictEqual(lines.map(l => l.map(p => p.text).join("")), ["x = \"abc", "/* хвост"]);
});

test("директива — только с начала строки", () =>
{
    assert.deepStrictEqual(marked(H.lines("  #include <stdio.h>")[0]), ["preproc:#include <stdio.h>"]);
    assert.deepStrictEqual(marked(H.lines("x = a # b")[0]), []);
});

test("строчный комментарий до конца строки", () =>
{
    assert.deepStrictEqual(marked(H.lines("x = 1; // int y")[0]), ["number:1", "comment:// int y"]);
});

test("число строк и текст сохраняются; \\r\\n как перевод строки; пустой код — одна пустая строка", () =>
{
    const code  = "int a;\r\n\r\n  b = 0x1F;\n";
    const lines = H.lines(code);

    assert.deepStrictEqual(lines.map(l => l.map(p => p.text).join("")), ["int a;", "", "  b = 0x1F;", ""]);
    assert.deepStrictEqual(H.lines(""), [[]]);
    assert.deepStrictEqual(H.lines(null), [[]]);
});

test("соседние куски одного вида склеены", () =>
{
    assert.deepStrictEqual(H.lines("a + b")[0], [{ text: "a + b", type: "plain" }]);
});
