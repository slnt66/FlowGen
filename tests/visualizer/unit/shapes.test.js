"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const path   = require("node:path");

["rules.js", "core/rules-check.js", "core/labels.js", "core/layout.js", "core/shapes.js"]
    .forEach(name => require(path.join(__dirname, "../../../visualizer", name)));

const { outline, arrowhead, knownShapes } = globalThis.FlowShapes;
const RULES = globalThis.FlowRules;
const BLOCK = { x: 10, y: 20, width: 200, height: 40 };

test("контуры всех фигур", () =>
{
    assert.deepStrictEqual(outline("terminator", BLOCK, RULES.shapes.terminator),
                           [{ type: "rect", x: 10, y: 20, width: 200, height: 40, rx: 20 }]);
    assert.deepStrictEqual(outline("process", BLOCK, RULES.shapes.process),
                           [{ type: "rect", x: 10, y: 20, width: 200, height: 40, rx: 0 }]);
    assert.deepStrictEqual(outline("predefined", BLOCK, { stripe: 10 }), [
        { type: "rect", x: 10, y: 20, width: 200, height: 40, rx: 0 },
        { type: "line", from: [20, 20], to: [20, 60] },
        { type: "line", from: [200, 20], to: [200, 60] }
    ]);
    assert.deepStrictEqual(outline("data", BLOCK, { slant: 14 }),
                           [{ type: "polygon", points: [[24, 20], [210, 20], [196, 60], [10, 60]] }]);
    assert.deepStrictEqual(outline("decision", BLOCK, {}),
                           [{ type: "polygon", points: [[110, 20], [210, 40], [110, 60], [10, 40]] }]);
    assert.deepStrictEqual(outline("preparation", BLOCK, { bevel: 18 }),
                           [{ type: "polygon", points: [[28, 20], [192, 20], [210, 40], [192, 60], [28, 60], [10, 40]] }]);
});

test("неизвестная фигура — исключение; имя метода объекта — тоже неизвестная фигура", () =>
{
    assert.throws(() => outline("cloud", BLOCK, {}), { message: "неизвестная фигура «cloud»" });
    assert.throws(() => outline("toString", BLOCK, {}), { message: "неизвестная фигура «toString»" });
});

test("наконечник стрелки: вершина в конце отрезка, основание назад на длину стрелки", () =>
{
    assert.deepStrictEqual(arrowhead([0, 0], [100, 0], 10).points, [[100, 0], [90, 4], [90, -4]]);
    assert.deepStrictEqual(arrowhead([100, 50], [0, 50], 10).points, [[0, 50], [10, 46], [10, 54]]);
    assert.deepStrictEqual(arrowhead([0, 100], [0, 0], 10).points, [[0, 0], [4, 10], [-4, 10]]);
});

test("каждая фигура правил умеет рисоваться, а настоящие правила проходят проверку с known от модулей", () =>
{
    const known = { layouts: globalThis.FlowLayout.layoutNames, shapes: knownShapes };

    Object.keys(RULES.shapes).forEach(name => assert.ok(Object.hasOwn(knownShapes, name), name));
    assert.deepStrictEqual(globalThis.FlowRulesCheck.check(RULES, known), []);
});
