"use strict";

const test   = require("node:test");
const assert = require("node:assert");

require("./app-fixtures.js");

const { empty, record, undo, redo, HISTORY_MAX } = globalThis.FlowHistory;

test("отмена и повтор возвращают снимки по порядку; новое действие забывает будущее", () =>
{
    let history = empty();
    let edits   = { a: 0 };

    [1, 2, 3].forEach(n =>
    {
        history = record(history, edits);
        edits   = { a: n };
    });

    const back1 = undo(history, edits);
    const back2 = undo(back1.history, back1.edits);
    const fwd   = redo(back2.history, back2.edits);

    assert.deepStrictEqual([back1.edits, back2.edits, fwd.edits], [{ a: 2 }, { a: 1 }, { a: 2 }]);
    assert.strictEqual(record(back2.history, back2.edits).future.length, 0);
});

test("нечего отменять или повторять — null", () =>
{
    assert.strictEqual(undo(empty(), {}), null);
    assert.strictEqual(redo(empty(), {}), null);
});

test("не больше 100 шагов: самые старые забываются", () =>
{
    let history = empty();

    for (let n = 0; n < HISTORY_MAX + 20; n++)
        history = record(history, { n });

    assert.strictEqual(HISTORY_MAX, 100);
    assert.strictEqual(history.past.length, 100);
    assert.deepStrictEqual(history.past[0], { n: 20 });
});
