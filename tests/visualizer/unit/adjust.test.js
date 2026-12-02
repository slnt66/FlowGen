"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const fs     = require("node:fs");
const path   = require("node:path");

["rules.js", "core/ir-reader.js", "core/labels.js", "core/layout.js", "core/adjust.js", "core/shapes.js",
 "core/svg-writer.js"].forEach(name => require(path.join(__dirname, "../../../visualizer", name)));

const { shapeProblems } = require("./drawing-checks.js");

const RULES  = globalThis.FlowRules;
const IR_DIR = path.join(__dirname, "../integration");
const layout = globalThis.FlowLayout.layoutFunction;
const adjust = globalThis.FlowAdjust.applyOffsets;

function functionsOf(name)
{
    const doc = globalThis.FlowIr.read(fs.readFileSync(path.join(IR_DIR, name), "utf8")).doc;

    return doc.functions.filter(e => e.state === "ok").map(e => e.fn);
}

function blockById(drawing, id)
{
    return drawing.blocks.find(b => b.id === id);
}

function sumDrawing()
{
    return layout(functionsOf("sum.json")[0], RULES, {});
}

const SHIFTS = [[37, 0], [0, -23], [-41, 29], [-600, -400]];

test("каждый блок каждой функции набора, четыре сдвига: линии ортогональны, касаются блоков, всё внутри схемы", () =>
{
    const files = ["sum.json", "02-if.json", "04-while.json", "05-for.json", "06-nested.json", "lab_05alt.json"];
    let   count = 0;

    files.forEach(name => functionsOf(name).forEach(fn =>
    {
        const base = layout(fn, RULES, {});

        base.blocks.forEach(block => SHIFTS.forEach(([dx, dy]) =>
        {
            const moved = adjust(base, { [block.id]: { dx, dy } }, RULES);

            assert.deepStrictEqual(shapeProblems(moved, RULES), [], `${name}: ${fn.name}, ${block.id} на (${dx}, ${dy})`);
            count++;
        }));
    }));
    assert.ok(count > 400, `сдвигов: ${count}`);
});

test("сдвинутый блок смещён относительно остальных ровно на сдвиг и отмечен как правленый", () =>
{
    const base  = sumDrawing();
    const moved = adjust(base, { "body/0": { dx: 30, dy: -12 } }, RULES);
    const a0    = blockById(base, "body/0");
    const a1    = blockById(moved, "body/0");
    const ref0  = blockById(base, "start");
    const ref1  = blockById(moved, "start");

    assert.strictEqual((a1.x - ref1.x) - (a0.x - ref0.x), 30);
    assert.strictEqual((a1.y - ref1.y) - (a0.y - ref0.y), -12);
    assert.strictEqual(a1.edited, true);
    assert.strictEqual(ref1.edited, false);
    assert.deepStrictEqual(a1.lines.map(l => [l.x - a1.x, l.y - a1.y]), a0.lines.map(l => [l.x - a0.x, l.y - a0.y]));
});

test("линия к сдвинутому вбок блоку становится ступенькой из трёх отрезков", () =>
{
    const moved = adjust(sumDrawing(), { "body/0": { dx: 50, dy: 0 } }, RULES);
    const into  = moved.edges.find(e => e.to === "body/0");

    assert.strictEqual(into.points.length, 4);
    assert.strictEqual(into.points[1][1], into.points[2][1], "средний отрезок горизонтальный");
});

test("подписи «да»/«нет» едут со своим ромбом, точки слияния остаются", () =>
{
    const base   = sumDrawing();
    const moved  = adjust(base, { "body/1/body/0": { dx: 15, dy: 10 } }, RULES);
    const start0 = blockById(base, "start");
    const start1 = blockById(moved, "start");
    const sx     = start1.x - start0.x;
    const sy     = start1.y - start0.y;

    base.labels.forEach((l, i) =>
        assert.deepStrictEqual([moved.labels[i].x - sx, moved.labels[i].y - sy], [l.x + 15, l.y + 10]));
    base.dots.forEach((d, i) => assert.deepStrictEqual([moved.dots[i].x - sx, moved.dots[i].y - sy], [d.x, d.y]));
});

test("блок вынесен за край — схема сдвигается и расширяется, поля сохраняются", () =>
{
    const base   = sumDrawing();
    const margin = RULES.sizes.chartMargin;
    const left   = adjust(base, { "body/2": { dx: -500, dy: 0 } }, RULES);
    const right  = adjust(base, { "body/2": { dx: 500, dy: 0 } }, RULES);

    assert.ok(left.width > base.width);
    assert.strictEqual(Math.min(...left.blocks.map(b => b.x)), margin);
    assert.ok(right.width > base.width);
    assert.strictEqual(Math.max(...right.blocks.map(b => b.x + b.width)), right.width - margin);
});

test("подпись «нет» у вынесенного за левый край ромба остаётся внутри схемы даже без полей", () =>
{
    const rules = structuredClone(RULES);

    rules.sizes.chartMargin = 0;

    const fn    = functionsOf("02-if.json")[0];
    const moved = adjust(layout(fn, rules, {}), { "body/0": { dx: -800, dy: 0 } }, rules);

    assert.deepStrictEqual(shapeProblems(moved, rules), []);
});

test("без сдвигов, с нулевыми и неверными сдвигами — тот же чертёж", () =>
{
    const base = sumDrawing();

    assert.strictEqual(adjust(base, {}, RULES), base);
    assert.strictEqual(adjust(base, undefined, RULES), base);
    assert.strictEqual(adjust(base, { "body/0": { dx: 0, dy: 0 } }, RULES), base);
    assert.strictEqual(adjust(base, { "body/0": { dx: NaN, dy: "5" } }, RULES), base);
    assert.strictEqual(adjust(base, { "body/9": { dx: 10, dy: 10 } }, RULES), base);
});

test("входной чертёж не меняется; результат повторяем и записывается в SVG", () =>
{
    const base   = sumDrawing();
    const before = JSON.stringify(base);
    const edits  = { "body/1": { dx: 20, dy: 5 }, "end": { dx: -30, dy: 40 } };
    const once   = adjust(base, edits, RULES);

    assert.strictEqual(JSON.stringify(base), before);
    assert.deepStrictEqual(adjust(base, edits, RULES), once);

    const svg = globalThis.FlowSvg.write(once, RULES);

    assert.ok(svg.endsWith("</svg>\n") && !svg.includes("NaN"));
});

test("сдвиг нескольких блоков сразу: связывающая их линия ортогональна", () =>
{
    const base  = sumDrawing();
    const moved = adjust(base, { "start": { dx: -40, dy: 0 }, "body/0": { dx: 60, dy: 15 } }, RULES);
    const link  = moved.edges.find(e => e.from === "start" && e.to === "body/0");

    assert.deepStrictEqual(shapeProblems(moved, RULES), []);
    assert.ok(link.points.length >= 3);
});
