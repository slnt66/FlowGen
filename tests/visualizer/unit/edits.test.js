"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const { sumFunction } = require("./app-fixtures.js");

const { identity, split, drawFunction, patch, reset } = globalThis.FlowEdits;
const RULES = globalThis.FlowRules;

test("опознание блока: вид и исходный текст из кода", () =>
{
    const fn = sumFunction();

    assert.deepStrictEqual(["start", "body/0", "body/1", "body/1/body/0", "end", "body/9"].map(id => identity(fn, id)), [
        { kind: "terminator", source: "int sum(int n)" },
        { kind: "decl", source: "int s = 0;" },
        { kind: "for", source: "int i = 1;i <= n;i++" },
        { kind: "if", source: "i % 2 == 0" },
        { kind: "terminator", source: "s" },
        null
    ]);
});

test("patch создаёт правку с видом и текстом блока, null убирает поле, пустая правка исчезает", () =>
{
    const fn  = sumFunction();
    const one = patch(fn, {}, "body/0", { text: "s обнуляется", dx: 10 });
    const two = patch(fn, one, "body/0", { dx: null });
    const out = patch(fn, two, "body/0", { text: null });

    assert.deepStrictEqual(one, { "body/0": { kind: "decl", source: "int s = 0;", text: "s обнуляется", dx: 10 } });
    assert.deepStrictEqual(two, { "body/0": { kind: "decl", source: "int s = 0;", text: "s обнуляется" } });
    assert.deepStrictEqual(out, {});
    assert.deepStrictEqual(patch(fn, one, "body/9", { text: "x" }), one, "несуществующий блок — правки те же");
    assert.deepStrictEqual(patch(fn, {}, "body/0", { unknown: 1 }), {}, "неизвестные поля не записываются");
});

test("split: текст и размер — раскладке, сдвиг — adjust; чужие правки — в unapplied", () =>
{
    const fn    = sumFunction();
    const edits = {
        "body/0": { kind: "decl", source: "int s = 0;", text: "обнулить", width: 260, dx: 5, dy: -3 },
        "body/2": { kind: "io", source: "printf(\"%d\\n\", s);", dy: 12 },
        "body/1": { kind: "decl", source: "int k = 1;", text: "чужая" },
        "body/7": { kind: "io", source: "x", text: "нет блока" }
    };

    assert.deepStrictEqual(split(fn, edits), {
        layoutEdits: { "body/0": { text: "обнулить", width: 260 } },
        offsets:     { "body/0": { dx: 5, dy: -3 }, "body/2": { dy: 12 } },
        unapplied:   ["body/1", "body/7"]
    });
});

test("чертёж с правками: текст, размер и сдвиг применены; неподошедшая правка — нет", () =>
{
    const fn      = sumFunction();
    const plain   = drawFunction(fn, {}, RULES);
    const edits   = patch(fn, patch(fn, {}, "body/0", { text: "обнулить", width: 260 }), "body/2", { dx: 40 });
    const drawing = drawFunction(fn, { ...edits, "body/1": { kind: "decl", source: "x", text: "чужая" } }, RULES);
    const block   = id => drawing.blocks.find(b => b.id === id);

    assert.strictEqual(block("body/0").title, "обнулить");
    assert.strictEqual(block("body/0").width, 260);
    assert.strictEqual(block("body/1").title, plain.blocks.find(b => b.id === "body/1").title);
    assert.ok(block("body/2").edited);
});

test("reset убирает правку блока, не меняя исходный объект", () =>
{
    const edits = { "body/0": { kind: "decl", source: "int s = 0;", text: "x" }, end: { kind: "terminator", source: "s", dy: 4 } };

    assert.deepStrictEqual(reset(edits, "body/0"), { end: edits.end });
    assert.ok("body/0" in edits);
});
