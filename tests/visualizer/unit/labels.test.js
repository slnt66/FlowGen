"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const fs     = require("node:fs");
const path   = require("node:path");

require(path.join(__dirname, "../../../visualizer/rules.js"));
require(path.join(__dirname, "../../../visualizer/core/ir-reader.js"));
require(path.join(__dirname, "../../../visualizer/core/labels.js"));

const RULES  = globalThis.FlowRules;
const KINDS  = RULES.nodeKinds;
const TEXT   = RULES.text;
const IR_DIR = path.join(__dirname, "../integration");
const { blockText, terminatorText, wrap } = globalThis.FlowLabels;

function functionsOf(name)
{
    const doc = globalThis.FlowIr.read(fs.readFileSync(path.join(IR_DIR, name), "utf8")).doc;

    return doc.functions.filter(entry => entry.state === "ok").map(entry => entry.fn);
}

function kindRule(node)
{
    return Object.hasOwn(KINDS, node.kind) ? KINDS[node.kind] : RULES.unknownKind;
}

// ----- подписи блоков -----

test("sum.c: нейтральные подписи и заголовок for по range", () =>
{
    const body = functionsOf("sum.json")[0].body;

    assert.deepStrictEqual([body[0], body[1], body[1].body[0], body[1].body[0].then[0], body[2]]
                               .map(node => blockText(node, kindRule(node))),
                           ["s := 0", "i := 1, n", "i mod 2 = 0", "s := s + i", "Вывод s"]);
});

test("без label — текст на C (как в формате версии 1)", () =>
{
    assert.strictEqual(blockText({ kind: "process", line: 1, text: "(*cols)++;" }, KINDS.process), "(*cols)++");
    assert.strictEqual(blockText({ kind: "if", line: 1, cond: "i % 2 == 0" }, KINDS.if), "i % 2 == 0");
});

test("заголовок for: шаг 1, шаг 2, убывание, без range", () =>
{
    const loops = functionsOf("05-for.json").map(fn => fn.body.find(node => node.kind === "for"));

    assert.deepStrictEqual(loops.map(node => blockText(node, KINDS.for)), [
        "i := 1, n",
        "; ; ",
        "i := 0, n - 1",
        "k := 0, 9, 2",
        "i := n, 1, -1",
        "i = 0; i < n && ok; i++"
    ]);
});

test("неизвестный вид: label, иначе text, иначе [вид]", () =>
{
    const rule = RULES.unknownKind;

    assert.strictEqual(blockText({ kind: "ternary", line: 3, text: "y = x > 0 ? x : -x;" }, rule),
                       "y = x > 0 ? x : -x");
    assert.strictEqual(blockText({ kind: "switch", line: 7, expr: "x", cases: [] }, rule), "[switch]");
    assert.strictEqual(blockText({ kind: "do_while", line: 4, label: "Повторять", text: "do" }, rule), "Повторять");
});

test("точка с запятой в конце текста C убирается правилом trimEnd, внутри строки — остаётся", () =>
{
    assert.strictEqual(blockText({ kind: "io", line: 8, text: 'printf("%d\\n", s);' }, KINDS.io), 'printf("%d\\n", s)');
    assert.strictEqual(blockText({ kind: "io", line: 8, text: 'puts("a;b");' }, KINDS.io), 'puts("a;b")');
    assert.strictEqual(blockText({ kind: "decl", line: 2, text: "int x; ;  " }, KINDS.decl), "int x");
    assert.strictEqual(blockText({ kind: "decl", line: 2, text: "int x;", label: "Объявить x" }, KINDS.decl),
                       "Объявить x");
    assert.strictEqual(blockText({ kind: "x", text: "a;" }, { label: "{text}" }), "a;", "без trimEnd текст как есть");
    assert.strictEqual(blockText({ kind: "x", text: ";" }, { label: "{text}", trimEnd: ";" }), "");
});

test("шаблоны: условие when, вложенное поле, число, первый подходящий вариант", () =>
{
    const rule = { label: [
        { when: { "range.step": "2" }, text: "через два: {range.var}" },
        "{missing} — не подойдёт",
        "{kind} в строке {line}"
    ] };

    assert.strictEqual(blockText({ kind: "for", line: 5, range: { var: "i", step: "2" } }, rule), "через два: i");
    assert.strictEqual(blockText({ kind: "for", line: 5, range: { var: "i", step: "1" } }, rule), "for в строке 5");
});

test("шаблоны: null, объект и отсутствующее поле не печатаются — вариант пропускается", () =>
{
    const rule = { label: ["{return}", "{range}", "{range.to.x}", "запасной"] };

    assert.strictEqual(blockText({ return: null, range: { to: "n" } }, rule), "запасной");
});

test("шаблоны: не подошёл ни один вариант — пустая строка", () =>
{
    assert.strictEqual(blockText({ kind: "x" }, { label: ["{text}", "{label}"] }), "");
});

test("шаблоны: поле с именем метода объекта не считается найденным", () =>
{
    assert.strictEqual(blockText({ kind: "x" }, { label: ["{toString}", "{constructor}", "нет"] }), "нет");
});

// ----- терминаторы -----

test("терминаторы: main — Начало и Конец, остальные — сигнатура и возврат", () =>
{
    const sum  = functionsOf("sum.json")[0];
    const main = functionsOf("lab_05alt.json").find(fn => fn.name === "main");

    assert.strictEqual(terminatorText(sum, "start", RULES), "int sum(int n)");
    assert.strictEqual(terminatorText({ ...sum, start_label: "sum(n)" }, "start", RULES), "sum(n)");
    assert.strictEqual(terminatorText(sum, "end", RULES), "Возврат s");
    assert.strictEqual(terminatorText(main, "start", RULES), "Начало");
    assert.strictEqual(terminatorText(main, "end", RULES), "Конец");
});

test("конечный терминатор: return_label, return версии 1, void, return без выражения", () =>
{
    const base = { name: "f", signature: "int f(void)", line: 1, status: "ok", body: [] };

    assert.strictEqual(terminatorText({ ...base, return: "a % 2 == 0", return_label: "a mod 2 = 0" }, "end", RULES),
                       "Возврат a mod 2 = 0");
    assert.strictEqual(terminatorText({ ...base, return: "x + 1" }, "end", RULES), "Возврат x + 1");
    assert.strictEqual(terminatorText({ ...base, return: null }, "end", RULES), "Конец");
    assert.strictEqual(terminatorText({ ...base, return: null, return_label: "ПУСТО" }, "end", RULES),
                       "Возврат ПУСТО");
    assert.strictEqual(terminatorText({ ...base, return: null, return_line: 3 }, "end", RULES), "Конец");
});

test("терминатор функции с именем метода объекта — по шаблону по умолчанию", () =>
{
    const fn = { name: "constructor", signature: "void constructor(void)", return: null };

    assert.strictEqual(terminatorText(fn, "start", RULES), "void constructor(void)");
});

// ----- перенос -----

const WRAP_RULE = { maxLines: 3, ellipsis: "…", breakAfter: ",(" };

const WRAP_TABLE = [
    ["s := 0", 10, ["s := 0"], false],
    ["abcdefghij", 10, ["abcdefghij"], false],
    ["Вывод сумма", 6, ["Вывод", "сумма"], false],
    ["printf(a,b)", 8, ["printf(", "a,b)"], false],
    ["f(alpha,beta)", 9, ["f(alpha,", "beta)"], false],
    ["x := a, y", 7, ["x := a,", "y"], false],
    ["a_very_long_identifier", 8, ["a_very_l", "ong_iden", "tifier"], false],
    ["один два три четыре пять шесть", 9, ["один два", "три", "четыре…"], true],
    ["abcdefghijklmnopqrstuvwxyz", 5, ["abcde", "fghij", "klmn…"], true],
    ["a    b", 3, ["a", "b"], false],
    ["  края  ", 10, ["края"], false],
    ["строка\nвторая", 20, ["строка вторая"], false],
    ["", 10, [], false],
    ["ab cd", 2.9, ["ab", "cd"], false],
    ["abc", 0, ["a", "b", "c"], false],
    ["≠≤≥ ≠≤≥", 3, ["≠≤≥", "≠≤≥"], false]
];

test("перенос: таблица «строка → строки»", () =>
{
    WRAP_TABLE.forEach(([text, maxChars, lines, cut]) =>
    {
        assert.deepStrictEqual(wrap(text, maxChars, WRAP_RULE), { lines, cut }, JSON.stringify(text));
    });
});

test("перенос: символы вне основной плоскости Юникода считаются по одному", () =>
{
    assert.deepStrictEqual(wrap("😀😀😀😀", 2, WRAP_RULE), { lines: ["😀😀", "😀😀"], cut: false });
});

test("перенос с настоящими правилами: подпись из lab_05alt в прямоугольнике процесса", () =>
{
    const shape    = RULES.shapes.process;
    const maxChars = shape.textWidth / (TEXT.fontSize * TEXT.charWidth);
    const label    = "sum := sum + (matrix[row_iter * cols + count] * matrix_t[count * rows + col_iter])";

    assert.deepStrictEqual(wrap(label, maxChars, TEXT), {
        lines: ["sum := sum + (", "matrix[row_iter * cols", "+ count] *", "matrix_t[count * rows…"],
        cut: true
    });
});

test("все узлы tests/ir: непустая подпись, строки не длиннее лимита", () =>
{
    const files = fs.readdirSync(IR_DIR)
                    .filter(name => name.endsWith(".json"))
                    .filter(name => globalThis.FlowIr.read(fs.readFileSync(path.join(IR_DIR, name), "utf8")).doc !== null);
    let   count = 0;

    function visit(node)
    {
        if (typeof node !== "object" || node === null || typeof node.kind !== "string") return;

        const rule     = kindRule(node);
        const shape    = RULES.shapes[rule.shape];
        const maxChars = Math.floor(shape.textWidth / (TEXT.fontSize * TEXT.charWidth));
        const text     = blockText(node, rule);
        const result   = wrap(text, maxChars, TEXT);

        assert.ok(text.length > 0, `пустая подпись: ${JSON.stringify(node)}`);
        assert.ok(result.lines.length >= 1 && result.lines.length <= TEXT.maxLines, text);
        result.lines.forEach(line => assert.ok(Array.from(line).length <= maxChars, `«${line}» из «${text}»`));
        count++;
        if (Object.hasOwn(KINDS, node.kind))
            ["then", "else", "body"].filter(key => Array.isArray(node[key])).forEach(key => node[key].forEach(visit));
    }

    files.forEach(name => functionsOf(name).forEach(fn => fn.body.forEach(visit)));
    assert.ok(count > 150, `проверено узлов: ${count}`);
});
