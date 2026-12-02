"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const fs     = require("node:fs");
const path   = require("node:path");

require(path.join(__dirname, "../../../visualizer/rules.js"));
require(path.join(__dirname, "../../../visualizer/core/ir-reader.js"));
require(path.join(__dirname, "../../../visualizer/core/labels.js"));
require(path.join(__dirname, "../../../visualizer/core/layout.js"));

const { drawingProblems } = require("./drawing-checks.js");

const RULES  = globalThis.FlowRules;
const IR_DIR = path.join(__dirname, "../integration");
const layout = globalThis.FlowLayout.layoutFunction;

function functionsOf(name)
{
    const doc = globalThis.FlowIr.read(fs.readFileSync(path.join(IR_DIR, name), "utf8")).doc;

    return doc.functions.filter(entry => entry.state === "ok").map(entry => entry.fn);
}

function allFunctions()
{
    return fs.readdirSync(IR_DIR)
             .filter(name => name.endsWith(".json"))
             .filter(name => globalThis.FlowIr.read(fs.readFileSync(path.join(IR_DIR, name), "utf8")).doc !== null)
             .flatMap(name => functionsOf(name).map(fn => ({ where: `${name}: ${fn.name}`, fn })));
}

function withRules(change)
{
    const rules = structuredClone(RULES);

    change(rules);
    return rules;
}

function kindRuleOf(node, rules)
{
    return Object.hasOwn(rules.nodeKinds, node.kind) ? rules.nodeKinds[node.kind] : rules.unknownKind;
}

function visibleCount(nodes, rules)
{
    return nodes.reduce((sum, node) =>
    {
        const known = Object.hasOwn(rules.nodeKinds, node.kind);
        const rule  = kindRuleOf(node, rules);
        let   inner = [];

        if (known && rule.layout === "branch") inner = [rule.yesBranch, rule.noBranch];
        if (known && rule.layout === "loop") inner = [rule.body];
        return sum + (rule.visible
                      ? 1 + inner.reduce((n, field) => n + visibleCount(node[field], rules), 0)
                      : 0);
    }, 0);
}

function blockById(drawing, id)
{
    return drawing.blocks.find(b => b.id === id);
}

// ----- свойства на всём наборе -----

const RULE_VARIANTS = {
    "правила по умолчанию": RULES,
    "«да» слева":           withRules(r => { r.edges.yesSide = "left"; }),
    "объявления скрыты":    withRules(r => { r.nodeKinds.decl.visible = false; }),
    "возврат for над заголовком, while — в вершину":
                            withRules(r =>
                            {
                                r.nodeKinds.for.backEntry   = "aboveHeader";
                                r.nodeKinds.while.backEntry = "headerLeft";
                            })
};

Object.keys(RULE_VARIANTS).forEach(variant =>
{
    test(`все функции tests/ir, ${variant}: чертёж без нарушений`, () =>
    {
        const rules = RULE_VARIANTS[variant];
        const items = allFunctions();

        items.forEach(({ where, fn }) =>
        {
            const drawing = layout(fn, rules, {});

            assert.deepStrictEqual(drawingProblems(drawing, rules), [], where);
            assert.strictEqual(drawing.blocks.length, visibleCount(fn.body, rules) + 2, where);
        });
        assert.ok(items.length >= 30, `функций: ${items.length}`);
    });
});

test("повторная раскладка даёт тот же чертёж", () =>
{
    allFunctions().forEach(({ where, fn }) =>
        assert.deepStrictEqual(layout(fn, RULES, {}), layout(fn, RULES, {}), where));
});

// ----- Пример sum -----

test("sum.c: id блоков — пути в дереве, тексты и строки кода", () =>
{
    const drawing = layout(functionsOf("sum.json")[0], RULES, {});

    assert.deepStrictEqual(drawing.blocks.map(b => [b.id, b.kind, b.shape, b.title, b.line, b.endLine]), [
        ["start", "terminator", "terminator", "int sum(int n)", 1, 1],
        ["body/0", "decl", "process", "s := 0", 2, 2],
        ["body/1", "for", "preparation", "i := 1, n", 3, 7],
        ["body/1/body/0", "if", "decision", "i mod 2 = 0", 4, 6],
        ["body/1/body/0/then/0", "process", "process", "s := s + i", 5, 5],
        ["body/2", "io", "data", "Вывод s", 8, 8],
        ["end", "terminator", "terminator", "Возврат s", 9, 10]
    ]);
});

test("sum.c: роли линий, стрелка только на возврате, замыкающем цикл", () =>
{
    const drawing = layout(functionsOf("sum.json")[0], RULES, {});
    const roles   = drawing.edges.map(e => `${e.role}${e.arrow ? "→" : ""}`);

    assert.deepStrictEqual(roles.slice().sort(), [
        "branch", "branch", "flow", "flow", "flow", "flow", "flow", "loopBack→", "loopExit", "merge"
    ]);
    assert.strictEqual(drawing.dots.length, 0);
    const withJunction = withRules(r => { r.edges.showJunction = true; });
    assert.strictEqual(layout(functionsOf("sum.json")[0], withJunction, {}).dots.length, 1);
});

test("у for черта охватывает только границы диапазона из шаблона", () =>
{
    const fn = structuredClone(functionsOf("sum.json")[0]);
    const id = "body/1";
    const rules = withRules(r =>
    {
        r.nodeKinds.for.label = "{range.var}:={range.from},{range.to},{range.step}";
    });
    fn.body[1] = { ...fn.body[1], range: { var: "i", from: "n", to: "1", step: "-1" } };

    const getBlock = edits => layout(fn, rules, edits).blocks.find(block => block.id === id);
    const charWidth = rules.text.fontSize * rules.text.charWidth;
    const block = getBlock({});
    const line = block.lines[0];

    assert.strictEqual(line.text, "i:=n,1,-1");
    assert.strictEqual(line.overline.left, -1.5 * charWidth);
    assert.strictEqual(line.overline.right, 1.5 * charWidth);
    assert.ok(line.y + line.overline.dy > block.y && line.overline.dy < 0);

    const shape = rules.shapes.preparation;
    const narrow = getBlock({ [id]: { width: shape.width - shape.textWidth + 5.1 * charWidth } });
    assert.ok(narrow.lines.length > 1);
    const marked = narrow.lines.map(({ text, overline }) =>
    {
        if (!overline) return "";
        const first = Math.round(overline.left / charWidth + text.length / 2);
        const last = Math.round(overline.right / charWidth + text.length / 2);

        return text.slice(first, last);
    });
    assert.strictEqual(marked.join(""), "n,1");
    assert.ok(getBlock({ [id]: { text: "другая подпись" } }).lines.every(item => !item.overline));
});

test("sum.c: возвратная линия for входит в левую вершину шестиугольника", () =>
{
    const drawing = layout(functionsOf("sum.json")[0], RULES, {});
    const header  = blockById(drawing, "body/1");
    const back    = drawing.edges.find(e => e.role === "loopBack");
    const last    = back.points[back.points.length - 1];

    assert.strictEqual(back.to, "body/1");
    assert.deepStrictEqual(last, [header.x, header.y + header.height / 2]);
});

// ----- ветвление: симметричные плечи -----

function armsOf(drawing, headerId)
{
    return drawing.edges.filter(e => e.role === "branch" && e.from === headerId)
                        .map(e => Math.abs(e.points[1][0] - e.points[0][0]));
}

test("плечи ветвления равны и не короче branchArm во всех ромбах набора", () =>
{
    const sizes = RULES.sizes;
    let   count = 0;

    allFunctions().forEach(({ where, fn }) =>
    {
        const drawing = layout(fn, RULES, {});

        drawing.blocks.filter(b => b.kind === "if").forEach(b =>
        {
            const arms = armsOf(drawing, b.id);

            assert.strictEqual(arms.length, 2, where);
            assert.ok(Math.abs(arms[0] - arms[1]) < 1e-9, `${where}, ${b.id}: плечи ${arms}`);
            assert.ok(arms[0] >= sizes.branchArm - 1e-9, `${where}, ${b.id}: плечо ${arms[0]}`);
            count++;
        });
    });
    assert.ok(count >= 20, `ромбов: ${count}`);
});

test("широкая ветка отодвигает обе оси ветвления одинаково", () =>
{
    const wide = { kind: "if", line: 2, cond: "x", then: [
        { kind: "if", line: 3, cond: "y", then: [{ kind: "process", line: 4, text: "a = 1;" }],
          else: [{ kind: "process", line: 5, text: "b = 1;" }] }
    ], else: [] };
    const fn      = { name: "f", signature: "void f(void)", line: 1, status: "ok", return: null, body: [wide] };
    const drawing = layout(fn, RULES, {});
    const outer   = drawing.edges.filter(e => e.role === "branch" && e.from === "body/0");
    const header  = blockById(drawing, "body/0");
    const center  = header.x + header.width / 2;
    const axes    = outer.map(e => e.points[1][0] - center);

    assert.ok(Math.abs(axes[0] + axes[1]) < 1e-9, `оси ${axes}`);
    assert.ok(Math.abs(axes[0]) > header.width / 2 + RULES.sizes.branchArm, "ось отодвинута шириной вложенной ветки");

    const limit = RULES.sizes.branchGap / 2 - 1e-9;

    drawing.blocks.filter(b => b.id.startsWith("body/0/then/"))
                  .forEach(b => assert.ok(b.x - center >= limit, `${b.id}: x = ${b.x - center}`));
    drawing.edges.filter(e => e.from !== null && e.from.startsWith("body/0/then/"))
                 .forEach(e => e.points.forEach(([x]) => assert.ok(x - center >= limit, `${e.role}: x = ${x - center}`)));
});

test("нулевые промежутки в правилах: отрезков нулевой длины нет", () =>
{
    const rules = withRules(r =>
    {
        ["branchArm", "loopEntryGap", "loopTail", "loopMargin"].forEach(key =>
        {
            r.sizes[key] = 0;
        });
    });

    allFunctions().forEach(({ where, fn }) =>
        layout(fn, rules, {}).edges.forEach(e => e.points.slice(1).forEach((p, i) =>
        {
            const q = e.points[i];

            assert.ok(p[0] !== q[0] || p[1] !== q[1], `${where}: ${e.role}, точка ${p}`);
        })));
});

test("«да» справа по умолчанию, слева — по правилу", () =>
{
    const fn = functionsOf("02-if.json")[1];

    [["right", RULES.edges.yesLabel], ["left", RULES.edges.noLabel]].forEach(([side, rightLabel]) =>
    {
        const drawing = layout(fn, withRules(r => { r.edges.yesSide = side; }), {});
        const header  = blockById(drawing, "body/1");
        const right   = drawing.labels.find(l => l.block === "body/1" && l.x > header.x + header.width / 2);

        assert.strictEqual(right.text, rightLabel, side);
    });
});

// ----- циклы -----

test("вложенные циклы: линии внешнего дальше от оси, чем внутреннего", () =>
{
    const drawing = layout(functionsOf("06-nested.json")[0], RULES, {});
    // Сравниваем расстояния вертикальных линий от оси
    const backX   = id => drawing.edges.find(e => e.role === "loopBack" && e.to === id).points[2][0];
    const exitX   = id => drawing.edges.find(e => e.role === "loopExit" && e.from === id).points[1][0];

    assert.ok(exitX("body/0") > exitX("body/0/body/1"));
    assert.ok(exitX("body/0/body/1") > exitX("body/0/body/1/body/0"));
    assert.ok(backX("body/0") < backX("body/0/body/1/body/0"));
});

test("while: возврат входит в линию над ромбом, подписи управляются правилом", () =>
{
    const drawing = layout(functionsOf("04-while.json")[0], RULES, {});
    const header  = blockById(drawing, "body/0");
    const back    = drawing.edges.find(e => e.role === "loopBack");
    const last    = back.points[back.points.length - 1];

    assert.strictEqual(back.to, null);
    assert.strictEqual(last[0], header.x + header.width / 2);
    assert.ok(last[1] < header.y);
    assert.deepStrictEqual(drawing.labels.map(l => l.text), [RULES.edges.yesLabel, RULES.edges.noLabel]);
    const noLabels = withRules(r => { r.nodeKinds.while.edgeLabels = false; });
    assert.deepStrictEqual(layout(functionsOf("04-while.json")[0], noLabels, {}).labels, []);
});

test("подписи линий только у if и циклов, разрешённых правилами", () =>
{
    allFunctions().forEach(({ where, fn }) =>
    {
        const drawing = layout(fn, RULES, {});
        const labeled = drawing.blocks.filter(b => b.kind === "if" || RULES.nodeKinds[b.kind]?.edgeLabels)
                                      .map(b => b.id);

        drawing.labels.forEach(l => assert.ok(labeled.includes(l.block), `${where}: подпись у ${l.block}`));
        labeled.forEach(id => assert.deepStrictEqual(drawing.labels.filter(l => l.block === id).map(l => l.text).sort(),
                                                 [RULES.edges.yesLabel, RULES.edges.noLabel].sort(),
                                                 `${where}: ${id}`));
    });
});

test("стрелки — ровно на возвратных линиях циклов, на остальных линиях их нет", () =>
{
    allFunctions().forEach(({ where, fn }) =>
        layout(fn, RULES, {}).edges.forEach((e, i) =>
            assert.strictEqual(e.arrow, e.role === "loopBack", `${where}: линия ${i} (${e.role})`)));
});

test("циклы симметричны: возврат и выход на одном расстоянии от оси заголовка во всех циклах набора", () =>
{
    const same = (p, q) => Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9;
    let   count = 0;

    const call   = line => ({ kind: "call", line, text: `long_function_name_${line}(argument_one, argument_two);` });
    const lopsided = ["for", "while"].flatMap(kind => [[[], [call(3)]], [[call(3)], []]].map(([then, other]) =>
    {
        const loop = kind === "for"
                     ? { kind, line: 2, init: "", cond: "x", step: "", body: [] }
                     : { kind, line: 2, cond: "x", body: [] };

        loop.body = [{ kind: "if", line: 3, cond: "y", then, else: other }];
        return { where: `${kind}, ветка ${then.length > 0 ? "«да»" : "«нет»"}`,
                 fn: { name: "f", signature: "void f(void)", line: 1, status: "ok", return: null, body: [loop] } };
    }));

    [...allFunctions(), ...lopsided].forEach(({ where, fn }) =>
    {
        const drawing = layout(fn, RULES, {});

        drawing.blocks.filter(b => b.kind === "for" || b.kind === "while").forEach(header =>
        {
            const center = header.x + header.width / 2;
            // У for возврат входит слева, у while сверху
            const entry  = header.kind === "for"
                           ? [header.x, header.y + header.height / 2]
                           : [center, header.y - RULES.sizes.loopEntryGap / 2];
            const back   = drawing.edges.find(e => e.role === "loopBack" && same(e.points[e.points.length - 1], entry));
            const exit   = drawing.edges.find(e => e.role === "loopExit" && e.from === header.id);
            const left   = center - Math.min(...back.points.map(p => p[0]));
            const right  = Math.max(...exit.points.map(p => p[0])) - center;

            assert.ok(Math.abs(left - right) < 1e-9, `${where}, ${header.id}: слева ${left}, справа ${right}`);
            count++;
        });
    });
    assert.ok(count >= 15, `циклов: ${count}`);
});

// ----- прочее -----

test("скрытые объявления не сдвигают id соседей", () =>
{
    const fn     = functionsOf("sum.json")[0];
    const hidden = layout(fn, withRules(r => { r.nodeKinds.decl.visible = false; }), {});

    assert.deepStrictEqual(hidden.blocks.map(b => b.id),
                           ["start", "body/1", "body/1/body/0", "body/1/body/0/then/0", "body/2", "end"]);
});

test("неизвестный вид — простой блок, вложенное не показывается", () =>
{
    const drawing = layout(functionsOf("08-unknown-kind.json")[0], RULES, {});

    assert.deepStrictEqual(drawing.blocks.map(b => b.title),
                           ["int future(int x)", "y := 0", "y = x > 0 ? x : -x", "[do_while]", "[switch]",
                            "y := y + 1", "Возврат y"]);
});

test("неизвестный способ раскладки в правилах — исключение с понятным текстом", () =>
{
    const rules = withRules(r => { r.nodeKinds.decl.layout = "grid"; });

    assert.throws(() => layout(functionsOf("sum.json")[0], rules, {}),
                  { message: "вид «decl»: неизвестный способ раскладки «grid»" });
});

test("layoutNames — способы раскладки, которые умеет код", () =>
{
    assert.deepStrictEqual(globalThis.FlowLayout.layoutNames, ["simple", "branch", "loop"]);
});

// ----- правки текста и размера -----

test("правка текста: новый текст, блок выше, остальные блоки на месте по оси", () =>
{
    const fn     = functionsOf("sum.json")[0];
    const before = layout(fn, RULES, {});
    const text   = "сумма чётных чисел от единицы до n включительно";
    const after  = layout(fn, RULES, { "body/0": { text } });
    const block  = blockById(after, "body/0");

    assert.strictEqual(block.title, text);
    assert.strictEqual(block.edited, true);
    assert.ok(block.height > blockById(before, "body/0").height);
    assert.ok(after.blocks.filter(b => b.id !== "body/0").every(b => !b.edited));
    assert.deepStrictEqual(drawingProblems(after, RULES), []);
});

test("правка текста не обрезается многоточием и сохраняет переводы строк", () =>
{
    const long   = Array.from({ length: 8 }, (_, i) => `строка ${i + 1}`).join("\n");
    const block  = blockById(layout(functionsOf("sum.json")[0], RULES, { "body/2": { text: long } }), "body/2");

    assert.strictEqual(block.lines.length, 8);
    assert.strictEqual(block.lines[7].text, "строка 8");
});

test("правка ширины и высоты; высота не меньше текста", () =>
{
    const fn      = functionsOf("sum.json")[0];
    const drawing = layout(fn, RULES, { "body/0": { width: 320, height: 90 }, "body/2": { height: 1 } });
    const wide    = blockById(drawing, "body/0");
    const low     = blockById(drawing, "body/2");

    assert.strictEqual(wide.width, 320);
    assert.strictEqual(wide.height, 90);
    assert.ok(low.height >= RULES.text.fontSize * RULES.text.lineHeight, `высота ${low.height}`);
    assert.deepStrictEqual(drawingProblems(drawing, RULES), []);
});

test("правка несуществующего блока ни на что не влияет", () =>
{
    const fn = functionsOf("sum.json")[0];

    assert.deepStrictEqual(layout(fn, RULES, { "body/9": { text: "x" } }), layout(fn, RULES, {}));
    assert.deepStrictEqual(layout(fn, RULES, undefined), layout(fn, RULES, {}));
});

test("правка ромба: широкий ромб — плечи по-прежнему равны", () =>
{
    const fn      = functionsOf("sum.json")[0];
    const drawing = layout(fn, RULES, { "body/1/body/0": { width: 400 } });
    const arms    = armsOf(drawing, "body/1/body/0");

    assert.strictEqual(arms[0], arms[1]);
    assert.deepStrictEqual(drawingProblems(drawing, RULES), []);
});
