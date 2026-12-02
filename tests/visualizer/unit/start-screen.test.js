"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const path   = require("node:path");

["rules.js", "core/rules-check.js", "core/ir-reader.js", "core/labels.js", "core/layout.js", "core/adjust.js",
 "core/shapes.js", "core/svg-writer.js", "core/tex-writer.js", "app/code-map.js", "app/document.js", "app/edits.js",
 "app/history.js", "app/actions.js", "app/session-store.js", "app/controller.js",
 "ui/background.js", "ui/start-screen.js"]
    .forEach(name => require(path.join(__dirname, "../../../visualizer", name)));

const B     = globalThis.FlowBackground;
const S     = globalThis.FlowStartScreen;
const RULES = globalThis.FlowRules;

function seeded(seed)
{
    let value = seed;

    return () =>
    {
        value = (value * 1103515245 + 12345) % 2147483648;
        return value / 2147483648;
    };
}

function walk(nodes, depth, visit)
{
    nodes.forEach(node =>
    {
        visit(node, depth);
        ["then", "else", "body"].filter(field => Array.isArray(node[field]))
                                .forEach(field => walk(node[field], depth + 1, visit));
    });
}

test("фон: 500 случайных функций раскладываются; узлов 1–6, вложенность не больше 2", () =>
{
    let seed = 1;

    while (seed <= 500)
    {
        const fn    = B.randomFunction(seeded(seed));
        let   count = 0;
        let   deep  = 0;

        walk(fn.body, 0, (node, depth) => { count++; deep = Math.max(deep, depth); });
        assert.ok(count >= 1 && count <= 6, `seed ${seed}: узлов ${count}`);
        assert.ok(deep <= 2, `seed ${seed}: вложенность ${deep}`);
        assert.doesNotThrow(() => globalThis.FlowLayout.layoutFunction(fn, RULES, {}), `seed ${seed}`);
        seed++;
    }
});

test("фон: один seed — одна и та же схема, разные — разные", () =>
{
    const a = B.randomChart(seeded(7), RULES);

    assert.deepStrictEqual(B.randomChart(seeded(7), RULES), a);
    assert.notStrictEqual(B.randomChart(seeded(8), RULES).path, a.path);
});

test("фон: контур — блоки и линии одним путём, сверху вниз, начало — скруглённый терминатор", () =>
{
    const fn      = { name: "", signature: "", line: 1, body: [{ kind: "process", line: 1, text: "" }] };
    const drawing = globalThis.FlowLayout.layoutFunction(fn, RULES, {});
    const pathD   = B.outlinePath(drawing, RULES);
    const parts   = pathD.split("M").filter(part => part !== "");
    const start   = drawing.blocks.find(b => b.id === "start");

    assert.strictEqual(parts.length, drawing.blocks.length + drawing.edges.length);
    assert.ok(parts[0].startsWith(`${start.x + start.height / 2} ${start.y}`), parts[0]);
    assert.match(parts[0], /a18 18 0 0 1/);
    assert.ok(!/NaN|undefined/.test(pathD));
    assert.deepStrictEqual(parts.map(part => /[az]/.test(part) ? "фигура" : "линия"),
                           ["фигура", "линия", "фигура", "линия", "фигура"]);
});

test("время сохранения: сегодня, вчера, дата, дата другого года", () =>
{
    const now = new Date(2026, 10, 5, 22, 0).getTime();

    assert.strictEqual(S.whenText(new Date(2026, 10, 5, 21, 40).getTime(), now), "сегодня, 21:40");
    assert.strictEqual(S.whenText(new Date(2026, 10, 4, 9, 5).getTime(), now), "вчера, 09:05");
    assert.strictEqual(S.whenText(new Date(2026, 10, 3, 18, 0).getTime(), now), "3 ноября, 18:00");
    assert.strictEqual(S.whenText(new Date(2025, 11, 28, 18, 0).getTime(), now), "28 декабря 2025, 18:00");
    assert.strictEqual(S.whenText(new Date(2026, 0, 1, 0, 0).getTime(), new Date(2026, 0, 2, 1, 0).getTime()),
                       "вчера, 00:00");
});

test("карточка «Продолжить»: файл, правки и время; без правок; без времени; нечего продолжать", () =>
{
    const now = new Date(2026, 10, 5, 22, 0).getTime();

    assert.deepStrictEqual(S.describeResume({ displayName: "sum.c", editCount: 2,
                                              savedAt: new Date(2026, 10, 5, 21, 40).getTime() }, now),
                           { file: "sum.c", details: "2 правки · сегодня, 21:40" });
    assert.deepStrictEqual(S.describeResume({ displayName: "a.c", editCount: 0, savedAt: null }, now),
                           { file: "a.c", details: "без правок" });
    assert.strictEqual(S.describeResume(null, now), null);
});
