"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const { sumLoaded } = require("./app-fixtures.js");

const A     = globalThis.FlowActions;
const RULES = globalThis.FlowRules;

function opened()
{
    return A.openDocument(A.initial(), sumLoaded());
}

function insertedLoaded()
{
    return sumLoaded(data =>
    {
        data.functions[0].body.splice(1, 0, { kind: "decl", line: 3, end_line: 3, text: "int k = 1;", label: "k := 1" });
    });
}

test("открытие: файл, первая вкладка, сообщения ядра, правки и история пусты", () =>
{
    const state = opened();

    assert.strictEqual(state.file.displayName, "sum.c");
    assert.deepStrictEqual(state.view, { functionIndex: 0, selectedId: null, zoom: 1 });
    assert.deepStrictEqual([state.edits, state.history.past], [{}, []]);
    assert.strictEqual(state.notices[0].line, 13);
});

test("неудачное открытие: прежний документ остаётся, сообщение об ошибке", () =>
{
    const before = opened();
    const after  = A.openDocument(before, { ...sumLoaded(), jsonText: "{" });

    assert.strictEqual(after.file, before.file);
    assert.match(after.notices[0].text, /^файл не открыт: файл не является JSON/);
    assert.strictEqual(after.notices[0].level, "error");
});

test("открытие другого файла сбрасывает правки и историю", () =>
{
    const edited = A.editBlock(opened(), "body/0", { text: "x" });
    const next   = A.openDocument(edited, sumLoaded());

    assert.deepStrictEqual([next.edits, next.history.past.length], [{}, 0]);
});

test("выбор вкладки, блока, строки кода (с переключением вкладки)", () =>
{
    const state = opened();

    assert.deepStrictEqual(A.selectFunction(state, 1).view, { functionIndex: 1, selectedId: null, zoom: 1 });
    assert.strictEqual(A.selectFunction(state, 7), state, "несуществующая вкладка — состояние то же");
    assert.strictEqual(A.selectBlock(state, "body/2").view.selectedId, "body/2");
    assert.deepStrictEqual(A.selectLine(A.selectFunction(state, 1), 5).view, { functionIndex: 0, selectedId: "body/1/body/0/then/0", zoom: 1 });
    assert.deepStrictEqual(A.selectLine(state, 13).view, { functionIndex: 1, selectedId: null, zoom: 1 }, "функция с ошибкой");
    assert.strictEqual(A.selectLine(state, 11), state, "строка вне функций");
});

test("правка, сброс блока, сброс функции — каждая с записью в историю; отмена и повтор", () =>
{
    let state = opened();

    state = A.editBlock(state, "body/0", { text: "обнулить s" });
    state = A.editBlock(state, "body/2", { dx: 30 });
    assert.deepStrictEqual(Object.keys(state.edits.sum), ["body/0", "body/2"]);

    state = A.resetBlock(state, "body/0");
    assert.deepStrictEqual(Object.keys(state.edits.sum), ["body/2"]);

    state = A.resetFunction(state);
    assert.deepStrictEqual(state.edits, {});
    assert.strictEqual(state.history.past.length, 4);

    state = A.undo(state);
    assert.deepStrictEqual(Object.keys(state.edits.sum), ["body/2"]);
    state = A.undo(A.undo(state));
    assert.deepStrictEqual(Object.keys(state.edits.sum), ["body/0"]);
    state = A.redo(state);
    assert.deepStrictEqual(Object.keys(state.edits.sum), ["body/0", "body/2"]);
});

test("правка, которая ничего не меняет, и правка функции с ошибкой — без записи в историю", () =>
{
    const state = A.editBlock(opened(), "body/0", { text: "x" });

    assert.strictEqual(A.editBlock(state, "body/0", { text: "x" }), state);
    assert.strictEqual(A.editBlock(A.selectFunction(state, 1), "body/0", { text: "y" }).history.past.length, 1);
    assert.strictEqual(A.undo(A.initial()).history.past.length, 0);
});

test("«Обновить»: вставка оператора перед правленым блоком — правка не переезжает, о ней сообщается", () =>
{
    let state = A.selectBlock(opened(), "body/0");

    state = A.editBlock(state, "body/0", { text: "обнулить s" });
    state = A.editBlock(state, "body/1", { width: 300 });
    state = A.refresh(state, insertedLoaded());

    const drawing = A.currentDrawing(state, RULES).drawing;
    const block   = id => drawing.blocks.find(b => b.id === id);

    assert.strictEqual(block("body/0").title, "обнулить s");
    assert.strictEqual(block("body/1").title, "k := 1");
    assert.notStrictEqual(block("body/1").width, 300, "правка for не досталась вставленному оператору");
    assert.notStrictEqual(block("body/2").width, 300, "и не нашла for по новому пути");
    assert.deepStrictEqual(state.notices.at(-1), { level: "warning", text: "правок не применено: 1 — блоки изменились в коде" });
    assert.strictEqual(state.view.selectedId, "body/0", "блок того же вида и текста остаётся выделенным");
    assert.strictEqual(state.history.past.length, 2, "история при «Обновить» сохраняется");
});

test("«Обновить»: по старому пути — оператор того же вида с другим текстом — правка не применяется", () =>
{
    let state = A.editBlock(A.openDocument(A.initial(), sumLoaded()), "body/0", { text: "обнулить s" });

    state = A.refresh(state, sumLoaded(data =>
    {
        data.functions[0].body.unshift({ kind: "decl", line: 2, end_line: 2, text: "int k = 1;", label: "k := 1" });
    }));

    const drawing = A.currentDrawing(state, RULES).drawing;

    assert.strictEqual(drawing.blocks.find(b => b.id === "body/0").title, "k := 1");
    assert.strictEqual(drawing.blocks.find(b => b.id === "body/1").title, "s := 0");
    assert.match(state.notices.at(-1).text, /правок не применено: 1/);
});

test("«Обновить»: выделенный блок изменился — выделение снимается; неудачное обновление — прежний файл", () =>
{
    const state   = A.selectBlock(opened(), "body/1");
    const changed = A.refresh(state, insertedLoaded());
    const failed  = A.refresh(state, { ...sumLoaded(), problem: "не найден flowgen.exe" });

    assert.strictEqual(changed.view.selectedId, null);
    assert.strictEqual(failed.file, state.file);
    assert.deepStrictEqual(failed.notices, [{ level: "error", text: "файл не обновлён: не найден flowgen.exe" }]);
});

test("масштаб ограничен; сообщения закрываются", () =>
{
    const state = opened();

    assert.deepStrictEqual([A.setZoom(state, 10).view.zoom, A.setZoom(state, 0.01).view.zoom, A.setZoom(state, NaN).view.zoom],
                           [A.ZOOM_MAX, A.ZOOM_MIN, 1]);
    assert.deepStrictEqual(A.dismissNotices(state).notices, []);
});

test("чертёж текущей функции: у функции с ошибкой чертежа нет", () =>
{
    const state = opened();

    assert.strictEqual(A.currentDrawing(state, RULES).drawing.blocks.length, 7);
    assert.deepStrictEqual(A.currentDrawing(A.selectFunction(state, 1), RULES), { drawing: null, problem: null });
});

test("действия не меняют исходное состояние", () =>
{
    const state  = opened();
    const before = JSON.stringify({ ...state, file: null });

    A.editBlock(state, "body/0", { text: "x" });
    A.selectLine(state, 5);
    A.setZoom(state, 2);
    assert.strictEqual(JSON.stringify({ ...state, file: null }), before);
});
