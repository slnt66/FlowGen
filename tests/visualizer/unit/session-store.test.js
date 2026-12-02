"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const { sumLoaded } = require("./app-fixtures.js");

const A = globalThis.FlowActions;
const { save, load, summary } = globalThis.FlowSession;

function workedOn()
{
    let state = A.openDocument(A.initial(), sumLoaded());

    state = A.editBlock(state, "body/0", { text: "обнулить s" });
    state = A.editBlock(state, "body/2", { dx: 20 });
    state = A.selectBlock(A.setZoom(state, 1.5), "body/2");
    return state;
}

test("сохранение и восстановление: код, схема, правки, вкладка, выделение, масштаб", () =>
{
    const state    = workedOn();
    const restored = load(save(state, 1762300000000));

    assert.strictEqual(restored.file.code, state.file.code);
    assert.strictEqual(restored.file.jsonText, state.file.jsonText);
    assert.deepStrictEqual(restored.file.ir.functions.map(e => e.state), ["ok", "error"]);
    assert.deepStrictEqual(restored.edits, state.edits);
    assert.deepStrictEqual(restored.view, state.view);
    assert.deepStrictEqual(restored.notices, state.notices, "сообщения ядра восстанавливаются из stderr");
    assert.deepStrictEqual(restored.history.past, [], "история не сохраняется");
});

test("пустая сессия (файл не открыт) восстанавливается чистым стартом", () =>
{
    assert.deepStrictEqual(load(save(A.initial(), 1)), A.initial());
});

test("испорченная, чужая и старая запись — null", () =>
{
    const good = JSON.parse(save(workedOn(), 1));

    [null, "", "{", "[]", JSON.stringify({ ...good, version: 2 }), JSON.stringify({ ...good, format: "x" }),
     JSON.stringify({ ...good, edits: { sum: { "body/0": { text: "без вида" } } } }),
     JSON.stringify({ ...good, view: null }),
     JSON.stringify({ ...good, file: { ...good.file, jsonText: "{" } })]
        .forEach(text => assert.strictEqual(load(text), null, String(text).slice(0, 60)));
});

test("номер вкладки вне файла и неверный масштаб исправляются", () =>
{
    const data = JSON.parse(save(workedOn(), 1));

    data.view = { functionIndex: 9, selectedId: null, zoom: 99 };

    const restored = load(JSON.stringify(data));

    assert.deepStrictEqual(restored.view, { functionIndex: 0, selectedId: null, zoom: A.ZOOM_MAX });
});

test("сводка для карточки «Продолжить»: имя файла, число правок, время", () =>
{
    assert.deepStrictEqual(summary(save(workedOn(), 1762300000000)), { displayName: "sum.c", editCount: 2, savedAt: 1762300000000 });
    assert.strictEqual(summary(save(A.initial(), 1)), null);
    assert.strictEqual(summary("{"), null);
});
