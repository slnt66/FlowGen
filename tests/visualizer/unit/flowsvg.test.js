"use strict";

const test     = require("node:test");
const assert   = require("node:assert");
const fs       = require("node:fs");
const os       = require("node:os");
const path     = require("node:path");
const { spawnSync } = require("node:child_process");

const TOOL   = path.join(__dirname, "../../../visualizer/tools/flowsvg.js");
const IR_DIR = path.join(__dirname, "../integration");

function run(args)
{
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "flowsvg-"));
    const result = spawnSync(process.execPath, [TOOL, ...args.map(a => a === "OUT" ? outDir : a)], { encoding: "utf8" });
    const files  = fs.readdirSync(outDir).sort();

    return { code: result.status, stderr: result.stderr, stdout: result.stdout, files, outDir };
}

const ir = name => path.join(IR_DIR, name);

test("все схемы записаны — код 0", () =>
{
    const r = run([ir("01-simple-kinds.json"), "-o", "OUT"]);

    assert.strictEqual(r.code, 0, r.stderr);
    assert.deepStrictEqual(r.files, ["01-simple-kinds-inc.svg", "01-simple-kinds-show.svg"]);
    assert.match(r.stderr, /01-simple-kinds\.json: схем записано: 2 из 2/);
});

test("функция с ошибкой ядра — код 1, остальные записаны, причина в сообщении", () =>
{
    const r = run([ir("sum.json"), "-o", "OUT"]);

    assert.strictEqual(r.code, 1);
    assert.deepStrictEqual(r.files, ["sum-sum.svg"]);
    assert.match(r.stderr, /sum\.json: find: схема не построена — ошибка разбора в строке 13: конструкция 'do-while'/);
});

test("повреждённые функции — код 1, целые записаны", () =>
{
    const r = run([ir("broken-structure.json"), "-o", "OUT"]);

    assert.strictEqual(r.code, 1);
    assert.deepStrictEqual(r.files, ["broken-structure-good_after.svg", "broken-structure-good_before.svg",
                                     "broken-structure-missing_end_line.svg"]);
    assert.match(r.stderr, /then_not_array: схема не построена — файл повреждён: узел «if» в строке 9/);
});

test("файл не JSON, нет файла, более новая версия — код 2, ничего не записано", () =>
{
    [["not-json.json", /не является JSON/], ["нет-такого.json", /не удалось прочитать файл/],
     ["bad-version.json", /более новой версией flowgen \(формат 3\)/]].forEach(([name, message]) =>
    {
        const r = run([ir(name), "-o", "OUT"]);

        assert.strictEqual(r.code, 2, name);
        assert.match(r.stderr, message);
        assert.deepStrictEqual(r.files, []);
    });
});

test("неверные аргументы — код 3 и справка; -h — справка в stdout, код 0", () =>
{
    [[], ["a.json", "b.json"], ["-o"], ["--svgg", "a.json"]].forEach(args =>
    {
        const r = run(args);

        assert.strictEqual(r.code, 3, JSON.stringify(args));
        assert.match(r.stderr, /Использование: node flowsvg\.js/);
    });

    const help = run(["-h"]);

    assert.strictEqual(help.code, 0);
    assert.match(help.stdout, /Использование/);
});

test("--tex — только документ LaTeX со всеми схемами; --svg --tex — оба вида", () =>
{
    const tex  = run([ir("lab_05alt.json"), "--tex", "-o", "OUT"]);
    const both = run([ir("sum.json"), "--svg", "--tex", "-o", "OUT"]);

    assert.strictEqual(tex.code, 0, tex.stderr);
    assert.deepStrictEqual(tex.files, ["lab_05alt.tex"]);
    assert.strictEqual((fs.readFileSync(path.join(tex.outDir, "lab_05alt.tex"), "utf8")
                          .match(/\\begin\{tikzpicture\}/g) ?? []).length, 5);
    assert.strictEqual(both.code, 1);
    assert.deepStrictEqual(both.files, ["sum-sum.svg", "sum.tex"]);
});

test("--tex без единой схемы — документ не пишется, причина в сообщении", () =>
{
    const r = run([ir("11-no-functions.json"), "--tex", "-o", "OUT"]);

    assert.strictEqual(r.code, 0);
    assert.deepStrictEqual(r.files, []);
    assert.match(r.stderr, /нет ни одной схемы — документ LaTeX не записан/);
});

test("без -o файлы пишутся рядом с JSON", () =>
{
    const dir  = fs.mkdtempSync(path.join(os.tmpdir(), "flowsvg-near-"));
    const json = path.join(dir, "prog.json");

    fs.copyFileSync(ir("sum.json"), json);

    const r = run([json]);

    assert.strictEqual(r.code, 1);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ["prog-sum.svg", "prog.json"]);
});

test("SVG выгрузки совпадает с FlowSvg.write в том же процессе байт в байт", () =>
{
    ["rules.js", "core/ir-reader.js", "core/labels.js", "core/layout.js", "core/shapes.js", "core/svg-writer.js"]
        .forEach(name => require(path.join(__dirname, "../../../visualizer", name)));

    const r   = run([ir("lab_05alt.json"), "-o", "OUT"]);
    const doc = globalThis.FlowIr.read(fs.readFileSync(ir("lab_05alt.json"), "utf8")).doc;

    assert.strictEqual(r.code, 0, r.stderr);
    doc.functions.forEach(entry =>
    {
        const expected = globalThis.FlowSvg.write(globalThis.FlowLayout.layoutFunction(entry.fn, globalThis.FlowRules, {}),
                                                  globalThis.FlowRules);

        assert.strictEqual(fs.readFileSync(path.join(r.outDir, `lab_05alt-${entry.name}.svg`), "utf8"), expected);
    });
});
