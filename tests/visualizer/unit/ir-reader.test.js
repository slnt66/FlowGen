"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const fs     = require("node:fs");
const path   = require("node:path");

require(path.join(__dirname, "../../../visualizer/core/ir-reader.js"));

const read   = globalThis.FlowIr.read;
const IR_DIR = path.join(__dirname, "../integration");

function readFile(name)
{
    return read(fs.readFileSync(path.join(IR_DIR, name), "utf8"));
}

function states(doc)
{
    return doc.functions.map(entry => entry.state);
}

const EXPECTED_STATES = {
    "01-simple-kinds.json":   ["ok", "ok"],
    "02-if.json":             ["ok", "ok", "ok", "ok"],
    "03-else-if.json":        ["ok"],
    "04-while.json":          ["ok", "ok"],
    "05-for.json":            ["ok", "ok", "ok", "ok", "ok", "ok"],
    "06-nested.json":         ["ok", "ok"],
    "07-error-function.json": ["ok", "error", "error", "ok"],
    "08-unknown-kind.json":   ["ok"],
    "09-long-labels.json":    ["ok"],
    "10-empty.json":          ["ok", "ok"],
    "11-no-functions.json":   [],
    "sum.json":               ["ok", "error"],
    "lab_05alt.json":         ["ok", "ok", "ok", "ok", "ok"],
    "broken-structure.json":  ["ok", "broken", "broken", "broken", "broken", "broken", "broken",
                               "broken", "broken", "broken", "broken", "ok", "ok"]
};

const EXPECTED_FILE_PROBLEMS = {
    "bad-format.json":     'это не файл flowgen: поле format должно быть "flowchart-ir"',
    "bad-version.json":    "файл создан более новой версией flowgen (формат 3), обновите программу",
    "missing-format.json": 'это не файл flowgen: поле format должно быть "flowchart-ir"',
    "not-json.json":       "файл не является JSON: повреждён или это не результат flowgen"
};

test("каждый файл tests/ir описан в ожидаемых результатах", () =>
{
    const described = [...Object.keys(EXPECTED_STATES), ...Object.keys(EXPECTED_FILE_PROBLEMS)].sort();
    const present   = fs.readdirSync(IR_DIR).filter(name => name.endsWith(".json")).sort();

    assert.deepStrictEqual(present, described);
});

test("состояния функций во всех правильных файлах", () =>
{
    Object.keys(EXPECTED_STATES).forEach(name =>
    {
        const result = readFile(name);

        assert.strictEqual(result.problem, null, name);
        assert.deepStrictEqual(states(result.doc), EXPECTED_STATES[name], name);
    });
});

test("ошибки уровня файла", () =>
{
    Object.keys(EXPECTED_FILE_PROBLEMS).forEach(name =>
    {
        assert.deepStrictEqual(readFile(name), { doc: null, problem: EXPECTED_FILE_PROBLEMS[name] }, name);
    });
});

test("документ sum.json: шапка и записи функций", () =>
{
    const doc = readFile("sum.json").doc;

    assert.strictEqual(doc.version, 2);
    assert.strictEqual(doc.source, "sum.c");
    assert.deepStrictEqual(doc.functions.map(e => [e.index, e.name, e.line, e.problem]),
                           [[0, "sum", 1, null], [1, "find", 12, null]]);
    assert.strictEqual(doc.functions[1].fn.error.message, "конструкция 'do-while' пока не поддерживается");
});

test("поля узлов отдаются как в JSON, без переименований", () =>
{
    const sum   = readFile("sum.json").doc.functions[0].fn;
    const loop  = sum.body[1];

    assert.strictEqual(sum.return_label, "s");
    assert.strictEqual(sum.end_line, 10);
    assert.deepStrictEqual({ ...loop.range }, { var: "i", from: "1", to: "n", step: "1" });
    assert.strictEqual(loop.body[0].label, "i mod 2 = 0");
});

test("документ и функции неизменяемы", () =>
{
    const doc  = readFile("sum.json").doc;
    const node = doc.functions[0].fn.body[0];

    assert.throws(() => { node.text = "x = 1;"; }, TypeError);
    assert.throws(() => { node.label = undefined; }, TypeError);
    assert.throws(() => { doc.functions.push({}); }, TypeError);
    assert.throws(() => { doc.functions[0].state = "error"; }, TypeError);
    assert.throws(() => { doc.functions[0].fn.body[1].range.to = "m"; }, TypeError);
});

test("повреждённые функции: имя, строка и описание проблемы", () =>
{
    const entries = readFile("broken-structure.json").doc.functions;
    const brief   = entries.filter(e => e.state === "broken").map(e => [e.name, e.line, e.problem]);

    assert.deepStrictEqual(brief, [
        ["node_without_kind", 4, "узел в строке 5: нет поля kind"],
        ["then_not_array", 8, "узел «if» в строке 9: поле then должно быть массивом"],
        ["ok_without_body", 12, "нет поля body"],
        ["error_without_message", 14, "поле error должно быть объектом { line, message }"],
        ["функция №6", null, 'описание функции должно быть объектом (сейчас "not an object")'],
        ["deep_bad_field", 17, "узел «io» в строке 20: поле text должно быть строкой"],
        ["range_without_to", 24, "узел «for» в строке 25: поле range должно быть объектом { var, from, to, step } из строк"],
        ["label_not_string", 29, "узел «process» в строке 30: поле label должно быть строкой"],
        ["end_line_not_number", 33, "узел «process» в строке 34: поле end_line должно быть номером строки (целым числом ≥ 1)"],
        ["return_label_not_string", 37, "поле return_label должно быть строкой"]
    ]);
    entries.filter(e => e.state === "broken").forEach(e => assert.strictEqual(e.fn, null));
});

test("нет необязательных полей версии 2 — функция в порядке", () =>
{
    const entry = readFile("broken-structure.json").doc.functions[11];

    assert.strictEqual(entry.name, "missing_end_line");
    assert.strictEqual(entry.state, "ok");
    assert.strictEqual("end_line" in entry.fn.body[0], false);
});

test("неизвестный вид: проверяются только kind и line, вложенное не трогается", () =>
{
    const body = readFile("08-unknown-kind.json").doc.functions[0].fn.body;

    assert.deepStrictEqual(body.map(node => node.kind), ["decl", "ternary", "do_while", "switch", "process"]);
    assert.deepStrictEqual({ ...body[2].body[1] }, { garbage: true });
});

function documentWith(nodes, version)
{
    return JSON.stringify({ format: "flowchart-ir", version: version ?? 2, source: "t.c", functions: [
        { name: "f", signature: "void f(void)", line: 1, status: "ok", return: null, body: nodes }
    ] });
}

test("документ версии 1 (без полей версии 2) читается", () =>
{
    const v1 = documentWith([
        { kind: "decl", line: 2, text: "int s = 0;" },
        { kind: "for", line: 3, init: "int i = 1", cond: "i <= n", step: "i++", body: [
            { kind: "if", line: 4, cond: "i % 2 == 0", then: [{ kind: "process", line: 5, text: "s += i;" }], else: [] }
        ] }
    ], 1);
    const result = read(v1);

    assert.strictEqual(result.problem, null);
    assert.strictEqual(result.doc.version, 1);
    assert.deepStrictEqual(states(result.doc), ["ok"]);
});

test("вид узла с именем метода объекта считается неизвестным, а не ломает проверку", () =>
{
    const result = read(documentWith([{ kind: "toString", line: 2, label: 5 }, { kind: "constructor", line: 3 }]));

    assert.deepStrictEqual(states(result.doc), ["ok"]);
});

test("неизвестный вид без line — повреждение", () =>
{
    const entry = read(documentWith([{ kind: "switch" }])).doc.functions[0];

    assert.strictEqual(entry.problem, "узел «switch»: нет поля line");
});

test("элемент тела не объект", () =>
{
    const entry = read(documentWith([{ kind: "while", line: 2, cond: "x", body: [5] }])).doc.functions[0];

    assert.strictEqual(entry.problem, "элемент тела должен быть объектом (сейчас 5)");
});

test("повреждение глубоко во вложенности указывает на свой узел", () =>
{
    const deep = { kind: "process", line: 9, text: "x = 1;" };
    let   node = deep;

    for (let line = 8; line >= 2; line--)
        node = { kind: "while", line, cond: "x", body: [node] };
    deep.text = null;

    const entry = read(documentWith([node])).doc.functions[0];

    assert.strictEqual(entry.problem, "узел «process» в строке 9: поле text должно быть строкой");
});

test("версии: 0, строка, дробная — неизвестная версия", () =>
{
    [0, "2", 1.5].forEach(version =>
    {
        const text = JSON.stringify({ format: "flowchart-ir", version, source: "t.c", functions: [] });

        assert.strictEqual(read(text).problem, `неизвестная версия формата: ${JSON.stringify(version)}`);
    });
});

test("нет source, нет functions, не объект, пустой текст", () =>
{
    assert.strictEqual(read(JSON.stringify({ format: "flowchart-ir", version: 2, functions: [] })).problem,
                       "нет поля source (имя исходного файла)");
    assert.strictEqual(read(JSON.stringify({ format: "flowchart-ir", version: 2, source: "t.c" })).problem,
                       "нет списка функций (поле functions)");
    assert.strictEqual(read("[1, 2]").problem, "файл не описывает схемы: ожидается объект JSON");
    assert.strictEqual(read("").problem, "файл не является JSON: повреждён или это не результат flowgen");
});

test("функция с ошибкой ядра: проверяется поле error, тело не нужно", () =>
{
    const text = JSON.stringify({ format: "flowchart-ir", version: 2, source: "t.c", functions: [
        { name: "g", signature: "int g(void)", line: 3, status: "error", error: { line: 0, message: "нет памяти" } },
        { name: "h", signature: "int h(void)", line: 5, status: "done" }
    ] });
    const entries = read(text).doc.functions;

    assert.deepStrictEqual(entries.map(e => [e.state, e.problem]), [
        ["error", null],
        ["broken", 'поле status должно быть "ok" или "error"']
    ]);
});
