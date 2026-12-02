"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const fs     = require("node:fs");
const path   = require("node:path");

["rules.js", "core/ir-reader.js", "core/labels.js", "core/layout.js", "core/shapes.js", "core/svg-writer.js"]
    .forEach(name => require(path.join(__dirname, "../../../visualizer", name)));

const RULES  = globalThis.FlowRules;
const IR_DIR = path.join(__dirname, "../integration");
const write  = globalThis.FlowSvg.write;
const layout = globalThis.FlowLayout.layoutFunction;

function sumDrawing()
{
    const doc = globalThis.FlowIr.read(fs.readFileSync(path.join(IR_DIR, "sum.json"), "utf8")).doc;

    return layout(doc.functions[0].fn, RULES, {});
}

function count(text, pattern)
{
    return (text.match(pattern) ?? []).length;
}

test("законченный документ: корневой элемент, размер, фон, перевод строки в конце", () =>
{
    const drawing = sumDrawing();
    const svg     = write(drawing, RULES);

    assert.ok(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${drawing.width}"`));
    assert.ok(svg.includes(`viewBox="0 0 ${drawing.width} ${drawing.height}"`));
    assert.ok(svg.includes('font-family="\'IBM Plex Mono\', Consolas, \'Courier New\', monospace"'));
    assert.ok(svg.endsWith("</svg>\n"));
});

test("sum.c: блок на каждый элемент чертежа, линия на каждую линию, стрелки только где нужно", () =>
{
    const drawing = sumDrawing();
    const svg     = write(drawing, RULES);

    assert.deepStrictEqual(Array.from(svg.matchAll(/data-id="([^"]+)"/g), m => m[1]), drawing.blocks.map(b => b.id));
    assert.strictEqual(count(svg, /<polyline /g), drawing.edges.length);
    assert.strictEqual(count(svg, /class="flow-arrow"/g), drawing.edges.filter(e => e.arrow).length);
    assert.strictEqual(count(svg, /<circle /g), drawing.dots.length);
    assert.ok(svg.includes(">i := 1, n</text>"));
    drawing.labels.forEach(label => assert.ok(svg.includes(`>${label.text}</text>`)));
});

test("подсказка блока: полный текст и строки кода", () =>
{
    const svg = write(sumDrawing(), RULES);

    assert.ok(svg.includes("<title>i := 1, n — строки 3–7</title>"));
    assert.ok(svg.includes("<title>s := 0 — строка 2</title>"));
    assert.ok(svg.includes("<title>Возврат s — строки 9–10</title>"));
});

test("заливка по виду блока из правил, иначе по умолчанию", () =>
{
    const rules = structuredClone(RULES);

    rules.style.blockFill.io = "#eef4fb";

    const svg = write(sumDrawing(), rules);

    assert.match(svg, /data-kind="io"><title>[^<]*<\/title><g class="flow-shape" fill="#eef4fb"/);
    assert.match(svg, /data-kind="decl"><title>[^<]*<\/title><g class="flow-shape" fill="#ffffff"/);
});

test("спецсимволы текста экранируются", () =>
{
    const drawing = {
        width: 100, height: 100, edges: [], labels: [], dots: [],
        blocks: [{ id: "body/0", kind: "process", shape: "process", x: 0, y: 0, width: 100, height: 40,
                   lines: [{ x: 50, y: 20, text: `a < b && "c" > 'd'` }], title: `a < b && "c"`,
                   line: null, endLine: null, edited: false }]
    };
    const svg = write(drawing, RULES);

    assert.ok(svg.includes(">a &lt; b &amp;&amp; &quot;c&quot; &gt; 'd'</text>"));
    assert.ok(svg.includes("<title>a &lt; b &amp;&amp; &quot;c&quot;</title>"));
    assert.ok(!svg.includes("— строка"), "у блока без строки кода подсказка без строки");
});

test("числа — не больше двух знаков после запятой, без -0 и экспоненты", () =>
{
    const drawing = {
        width: 100.123456, height: 50, labels: [], dots: [], blocks: [],
        edges: [{ role: "flow", points: [[-0.0000001, 1 / 3], [1e-9, 2.005]], arrow: false, from: null, to: null }]
    };
    const svg = write(drawing, RULES);

    assert.ok(svg.includes('width="100.12"'));
    assert.ok(svg.includes('<polyline points="0,0.33 0,2.01"/>'));
});

test("одинаковый чертёж — одинаковый текст; все функции набора записываются", () =>
{
    assert.strictEqual(write(sumDrawing(), RULES), write(sumDrawing(), RULES));

    fs.readdirSync(IR_DIR).filter(name => name.endsWith(".json")).forEach(name =>
    {
        const doc = globalThis.FlowIr.read(fs.readFileSync(path.join(IR_DIR, name), "utf8")).doc;

        (doc?.functions ?? []).filter(e => e.state === "ok").forEach(e =>
        {
            const svg = write(layout(e.fn, RULES, {}), RULES);

            assert.ok(svg.startsWith("<svg ") && svg.endsWith("</svg>\n"), `${name}: ${e.name}`);
            assert.ok(!svg.includes("undefined") && !svg.includes("NaN"), `${name}: ${e.name}`);
        });
    });
});
