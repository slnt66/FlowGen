"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const fs     = require("node:fs");
const path   = require("node:path");

["rules.js", "core/ir-reader.js", "core/labels.js", "core/layout.js", "core/shapes.js", "core/tex-writer.js"]
    .forEach(name => require(path.join(__dirname, "../../../visualizer", name)));

const RULES  = globalThis.FlowRules;
const IR_DIR = path.join(__dirname, "../integration");
const { document, escapeText } = globalThis.FlowTex;
const layout = globalThis.FlowLayout.layoutFunction;

function chartsOf(name)
{
    const doc = globalThis.FlowIr.read(fs.readFileSync(path.join(IR_DIR, name), "utf8")).doc;

    return doc.functions.filter(e => e.state === "ok").map(e => ({ name: e.name, drawing: layout(e.fn, RULES, {}) }));
}

function count(text, pattern)
{
    return (text.match(pattern) ?? []).length;
}

test("документ: класс standalone, ветки pdflatex и xelatex, конец документа", () =>
{
    const tex = document(chartsOf("sum.json"), RULES);

    assert.ok(tex.includes("\\documentclass[tikz, border=0pt]{standalone}"));
    assert.ok(tex.includes("\\ifPDFTeX\n  \\usepackage[T2A]{fontenc}\n  \\usepackage[utf8]{inputenc}\n\\else\n  \\usepackage{fontspec}"));
    assert.ok(tex.endsWith("\\end{document}\n"));
});

test("шрифт для xelatex — по списку из правил, затем запасной с кириллицей; общие семейства пропускаются", () =>
{
    const rules = structuredClone(RULES);

    rules.text.fontFamily = "'IBM Plex Mono', \"DejaVu Sans Mono\", monospace";

    const tex = document([], rules);

    assert.ok(tex.includes("\\IfFontExistsTF{IBM Plex Mono}{\\setmonofont{IBM Plex Mono}}"
                           + "{\\IfFontExistsTF{DejaVu Sans Mono}{\\setmonofont{DejaVu Sans Mono}}{}}"));
    assert.ok(!tex.includes("{monospace}"));
});

test("страница на схему: tikzpicture с комментарием имени функции", () =>
{
    const charts = chartsOf("lab_05alt.json");
    const tex    = document(charts, RULES);

    assert.strictEqual(count(tex, /\\begin\{tikzpicture\}\[flow\]/g), charts.length);
    charts.forEach(chart => assert.ok(tex.includes(`% ${chart.name}\n\\begin{tikzpicture}`), chart.name));
});

test("sum.c: линии, наконечники, блоки, текст и точки слияния", () =>
{
    const chart = chartsOf("sum.json")[0];
    const tex   = document([chart], RULES);
    const arrows = chart.drawing.edges.filter(e => e.arrow).length;
    const parts  = chart.drawing.blocks.reduce((n, b) => n + (b.shape === "predefined" ? 3 : 1), 0);

    const overlines = chart.drawing.blocks.flatMap(b => FlowShapes.labelLines(b));

    assert.strictEqual(overlines.length, 1);
    assert.strictEqual(count(tex, /\\draw\[draw=flow\d+\] \(/g), chart.drawing.edges.length + overlines.length);
    assert.strictEqual(count(tex, /\\filldraw\[fill=flow\d+, draw=flow\d+\]/g), arrows + parts);
    assert.strictEqual(count(tex, /\\node\[flowcode/g), chart.drawing.blocks.reduce((n, b) => n + b.lines.length, 0));
    assert.strictEqual(count(tex, /circle\[radius=/g), chart.drawing.dots.length);
    assert.ok(tex.includes("{i\\ :=\\ 1,{}\\ n}"));
    assert.ok(tex.includes("[rounded corners="));
});

test("цвета: \\definecolor по одному на цвет, #rgb разворачивается", () =>
{
    const rules = structuredClone(RULES);

    rules.style.stroke = "#333";

    const tex = document(chartsOf("sum.json"), rules);

    assert.ok(tex.includes("\\definecolor{flow"), "есть определения цветов");
    assert.strictEqual(count(tex, /\{HTML\}\{333333\}/g), 1);
    assert.strictEqual(count(tex, /\{HTML\}\{FFFFFF\}/g), 1, "белый фон и белая заливка — один цвет");
});

const ESCAPE_TABLE = [
    ["s := s + i", "s\\ :=\\ s\\ +\\ i"],
    ["a\\b", "a\\textbackslash{}b"],
    ["{x}", "\\{x\\}"],
    ["$&#%_", "\\$\\&\\#\\%\\_"],
    ["^~", "\\textasciicircum{}\\textasciitilde{}"],
    ["a ≠ b ≤ c ≥ d …", "a\\ $\\neq$\\ b\\ $\\leq$\\ c\\ $\\geq$\\ d\\ \\ldots{}"],
    ["<<--,,", "<{}<{}-{}-{},{},{}"],
    ['"x"', '"{}x"{}'],
    ["Вывод «итог» — №1", "Вывод\\ «итог»\\ —\\ №1"],
    ["ёЁ", "ёЁ"],
    ["😀 ∑", "?\\ ?"]
];

test("экранирование: таблица «текст → LaTeX»", () =>
{
    ESCAPE_TABLE.forEach(([text, expected]) => assert.strictEqual(escapeText(text), expected, text));
});

test("одинаковые схемы — одинаковый текст; все функции набора записываются без undefined и NaN", () =>
{
    assert.strictEqual(document(chartsOf("sum.json"), RULES), document(chartsOf("sum.json"), RULES));

    fs.readdirSync(IR_DIR).filter(name => name.endsWith(".json")).forEach(name =>
    {
        if (globalThis.FlowIr.read(fs.readFileSync(path.join(IR_DIR, name), "utf8")).doc === null) return;

        const tex = document(chartsOf(name), RULES);

        assert.ok(!tex.includes("undefined") && !tex.includes("NaN"), name);
    });
});
