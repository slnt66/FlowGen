"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const path   = require("node:path");

require(path.join(__dirname, "../../../visualizer/rules.js"));
require(path.join(__dirname, "../../../visualizer/core/rules-check.js"));

const RULES = globalThis.FlowRules;
const check = globalThis.FlowRulesCheck.check;

const KNOWN = {
    layouts: ["simple", "branch", "loop"],
    shapes: { terminator: [], process: [], predefined: ["stripe"], data: ["slant"],
              decision: [], preparation: ["bevel"] }
};

function problemsAfter(spoil)
{
    const rules = structuredClone(RULES);

    spoil(rules);
    return check(rules, KNOWN);
}

test("настоящий файл правил проходит проверку", () =>
{
    assert.deepStrictEqual(check(RULES, KNOWN), []);
});

test("проверка не меняет правила", () =>
{
    const before = JSON.stringify(RULES);

    check(RULES, KNOWN);
    assert.strictEqual(JSON.stringify(RULES), before);
});

test("правила не объект", () =>
{
    assert.deepStrictEqual(check(null, KNOWN), ["правила: нужен объект (сейчас null)"]);
});

test("нет раздела — одно сообщение, остальные разделы проверяются", () =>
{
    assert.deepStrictEqual(problemsAfter(r => delete r.sizes), ["sizes: нет раздела (нет поля)"]);
});

test("пустой объект — сообщение о каждом разделе", () =>
{
    assert.strictEqual(check({}, KNOWN).length, 8);
});

test("вид узла: фигура неизвестна программе и не описана в правилах", () =>
{
    assert.deepStrictEqual(problemsAfter(r => { r.nodeKinds.call.shape = "cloud"; }), [
        "nodeKinds.call.shape: фигура «cloud» неизвестна программе",
        "nodeKinds.call.shape: фигуры «cloud» нет в разделе shapes"
    ]);
});

test("вид узла: фигура известна программе, но удалена из правил", () =>
{
    assert.deepStrictEqual(problemsAfter(r => delete r.shapes.data),
                           ["nodeKinds.io.shape: фигуры «data» нет в разделе shapes"]);
});

test("вид узла: неизвестный способ раскладки", () =>
{
    assert.deepStrictEqual(problemsAfter(r => { r.nodeKinds.decl.layout = "grid"; }),
                           ['nodeKinds.decl.layout: нужно одно из: simple, branch, loop (сейчас "grid")']);
});

test("ветвление без поля ветки «нет»", () =>
{
    assert.deepStrictEqual(problemsAfter(r => delete r.nodeKinds.if.noBranch),
                           ["nodeKinds.if.noBranch: нужно имя поля ветки «нет» (нет поля)"]);
});

test("цикл: неверная точка входа возвратной линии и edgeLabels не флаг", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        r.nodeKinds.for.backEntry = "top";
        r.nodeKinds.for.edgeLabels = "нет";
    }), [
        'nodeKinds.for.backEntry: нужно одно из: aboveHeader, headerLeft (сейчас "top")',
        'nodeKinds.for.edgeLabels: нужно true или false (сейчас "нет")'
    ]);
});

test("trimEnd не строка; без trimEnd — не ошибка", () =>
{
    assert.deepStrictEqual(problemsAfter(r => { r.nodeKinds.io.trimEnd = 59; }),
                           ["nodeKinds.io.trimEnd: нужно строка из символов, убираемых с конца подписи (сейчас 59)"]);
    assert.deepStrictEqual(problemsAfter(r => delete r.nodeKinds.io.trimEnd), []);
});

test("visible не флаг", () =>
{
    assert.deepStrictEqual(problemsAfter(r => { r.nodeKinds.decl.visible = 0; }),
                           ["nodeKinds.decl.visible: нужно true или false (сейчас 0)"]);
});

test("шаблон подписи: число и пустой список", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        r.nodeKinds.io.label = 5;
        r.nodeKinds.call.label = [];
    }), [
        "nodeKinds.call.label: нужна строка или непустой список вариантов (сейчас [])",
        "nodeKinds.io.label: нужна строка или непустой список вариантов (сейчас 5)"
    ]);
});

test("шаблон подписи: вариант-объект без text и when с числом", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        r.nodeKinds.for.label[0] = { when: { "range.step": 1 }, text: "{range.var}" };
        r.nodeKinds.for.label[1] = { when: {} };
    }), [
        "nodeKinds.for.label[0].when: нужен объект «поле: строка»",
        'nodeKinds.for.label[1]: нужна строка или { when, text } (сейчас {"when":{}})'
    ]);
});

test("шаблон подписи: непарная скобка и пустое поле", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        r.nodeKinds.process.label = ["{label", "{text}"];
        r.nodeKinds.decl.label = "Объявить {}";
    }), [
        "nodeKinds.process.label[0]: непарные фигурные скобки или пустое поле {} в «{label»",
        "nodeKinds.decl.label: непарные фигурные скобки или пустое поле {} в «Объявить {}»"
    ]);
});

test("неизвестный вид — только простой блок", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        r.unknownKind.layout = "branch";
        r.unknownKind.yesBranch = "then";
        r.unknownKind.noBranch = "else";
    }), ["unknownKind.layout: неизвестный вид показывается только простым блоком (simple)"]);
});

test("терминаторы: нет шаблона по умолчанию, byName не объект", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        delete r.terminators.end.default;
        r.terminators.start.byName = "main";
    }), [
        'terminators.start.byName: нужен объект «имя функции: шаблон» (сейчас "main")',
        "terminators.end.default: нужна строка или непустой список вариантов (нет поля)"
    ]);
});

test("терминаторы: фигура неизвестна", () =>
{
    assert.deepStrictEqual(problemsAfter(r => { r.terminators.shape = "oval"; }), [
        "terminators.shape: фигура «oval» неизвестна программе",
        "terminators.shape: фигуры «oval» нет в разделе shapes"
    ]);
});

test("фигура: нет ширины", () =>
{
    assert.deepStrictEqual(problemsAfter(r => delete r.shapes.decision.width),
                           ["shapes.decision.width: нужно положительное число (нет поля)"]);
});

test("фигура: текст шире фигуры", () =>
{
    assert.deepStrictEqual(problemsAfter(r => { r.shapes.decision.textWidth = 300; }),
                           ["shapes.decision: textWidth (300) больше width (240)"]);
});

test("фигура: нет особого поля контура", () =>
{
    assert.deepStrictEqual(problemsAfter(r => delete r.shapes.predefined.stripe),
                           ["shapes.predefined.stripe: нужно число ≥ 0 (нет поля)"]);
});

test("размеры: отрицательное плечо ветвления и строка вместо числа", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        r.sizes.branchArm = -5;
        r.sizes.verticalGap = "26";
    }), [
        'sizes.verticalGap: нужно число ≥ 0 (сейчас "26")',
        "sizes.branchArm: нужно число ≥ 0 (сейчас -5)"
    ]);
});

test("текст: maxLines не целое и не меньше 1", () =>
{
    assert.deepStrictEqual(problemsAfter(r => { r.text.maxLines = 2.5; }),
                           ["text.maxLines: нужно целое число ≥ 1 (сейчас 2.5)"]);
    assert.deepStrictEqual(problemsAfter(r => { r.text.maxLines = 0; }),
                           ["text.maxLines: нужно целое число ≥ 1 (сейчас 0)"]);
});

test("линии: сторона ветки «да» и роль без стрелки", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        r.edges.yesSide = "up";
        delete r.edges.arrowAtEnd.loopExit;
    }), [
        'edges.yesSide: нужно одно из: left, right (сейчас "up")',
        "edges.arrowAtEnd.loopExit: нужно true или false (нет поля)"
    ]);
});

test("линии: arrowAtEnd не объект", () =>
{
    assert.deepStrictEqual(problemsAfter(r => { r.edges.arrowAtEnd = true; }),
                           ["edges.arrowAtEnd: нужен объект «роль линии: true или false» (сейчас true)"]);
});

test("оформление: нет заливки по умолчанию, нулевая толщина линии", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        r.style.blockFill = { io: "#eef4fb" };
        r.style.strokeWidth = 0;
    }), [
        "style.strokeWidth: нужно положительное число (сейчас 0)",
        "style.blockFill.default: нужно цвет вида #rrggbb (нет поля)"
    ]);
});

test("цвет — только #rrggbb или #rgb: имя цвета CSS не годится для LaTeX", () =>
{
    assert.deepStrictEqual(problemsAfter(r =>
    {
        r.style.stroke = "black";
        r.style.text = "#333";
        r.style.blockFill.io = "#eef4fb";
    }), ['style.stroke: нужно цвет вида #rrggbb (сейчас "black")']);
});

test("несколько ошибок в разных разделах — все сразу", () =>
{
    const problems = problemsAfter(r =>
    {
        r.shapes.process.minHeight = 0;
        r.text.fontSize = null;
        r.style.stroke = "";
    });

    assert.strictEqual(problems.length, 3);
});
