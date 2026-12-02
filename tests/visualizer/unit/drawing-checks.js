"use strict";

const EPS = 0.01;

function segmentsOf(drawing)
{
    const segments = [];

    drawing.edges.forEach((edge, e) =>
        edge.points.slice(1).forEach((p, i) => segments.push({ edge: e, role: edge.role, a: edge.points[i], b: p })));
    return segments;
}

const isVertical   = s => Math.abs(s.a[0] - s.b[0]) < EPS;
const isHorizontal = s => Math.abs(s.a[1] - s.b[1]) < EPS;

function overlapLength(a1, a2, b1, b2)
{
    return Math.min(Math.max(a1, a2), Math.max(b1, b2)) - Math.max(Math.min(a1, a2), Math.min(b1, b2));
}

// Касание границы блока не считается пересечением
function crossesInterior(s, b)
{
    const left = b.x + 1, right = b.x + b.width - 1, top = b.y + 1, bottom = b.y + b.height - 1;
    let   crosses = false;

    if (isVertical(s))
        crosses = s.a[0] > left && s.a[0] < right && overlapLength(s.a[1], s.b[1], top, bottom) > 0;
    else if (isHorizontal(s))
        crosses = s.a[1] > top && s.a[1] < bottom && overlapLength(s.a[0], s.b[0], left, right) > 0;
    return crosses;
}

function rectsOverlap(p, q)
{
    return p.x < q.x + q.width - EPS && q.x < p.x + p.width - EPS
        && p.y < q.y + q.height - EPS && q.y < p.y + p.height - EPS;
}

// У ромба проверяем текст по наклонным сторонам
function lineFits(line, block, rules)
{
    const halfW = Array.from(line.text).length * rules.text.fontSize * rules.text.charWidth / 2;
    const halfH = rules.text.fontSize / 2;
    const dx    = Math.abs(line.x - (block.x + block.width / 2)) + halfW;
    const dy    = Math.abs(line.y - (block.y + block.height / 2)) + halfH;

    return block.shape === "decision"
           ? dx / (block.width / 2) + dy / (block.height / 2) <= 1 + EPS
           : dx <= block.width / 2 + EPS && dy <= block.height / 2 + EPS;
}

function labelBox(label, rules)
{
    const size  = rules.edges.labelFontSize;
    const width = Array.from(label.text).length * size * rules.text.charWidth;
    let   x     = label.x;

    if (label.anchor === "end")
        x = label.x - width;
    else if (label.anchor === "middle")
        x = label.x - width / 2;
    return { x, y: label.y - size, width, height: size };
}

function onBorder([x, y], b)
{
    const inX = x >= b.x - EPS && x <= b.x + b.width + EPS;
    const inY = y >= b.y - EPS && y <= b.y + b.height + EPS;

    return (inX && (Math.abs(y - b.y) < EPS || Math.abs(y - b.y - b.height) < EPS))
        || (inY && (Math.abs(x - b.x) < EPS || Math.abs(x - b.x - b.width) < EPS));
}

function attachmentProblems(drawing)
{
    const problems = [];
    const byId     = new Map();

    drawing.blocks.forEach(b =>
    {
        if (byId.has(b.id)) problems.push(`повторяется id блока «${b.id}»`);
        byId.set(b.id, b);
    });
    drawing.edges.forEach((e, i) =>
    {
        const first = e.points[0];
        const last  = e.points[e.points.length - 1];

        if (e.from !== null && !(byId.has(e.from) && onBorder(first, byId.get(e.from))))
            problems.push(`линия ${i} (${e.role}) не начинается на границе блока «${e.from}»`);
        if (e.to !== null && !(byId.has(e.to) && onBorder(last, byId.get(e.to))))
            problems.push(`линия ${i} (${e.role}) не кончается на границе блока «${e.to}»`);
    });
    return problems;
}

function shapeProblems(drawing, rules)
{
    const problems = [];
    const inside   = (x, y) => x >= -EPS && y >= -EPS && x <= drawing.width + EPS && y <= drawing.height + EPS;

    drawing.blocks.forEach(b =>
    {
        if (!inside(b.x, b.y) || !inside(b.x + b.width, b.y + b.height))
            problems.push(`блок «${b.id}» выходит за границы схемы`);
        b.lines.forEach(line =>
        {
            if (!lineFits(line, b, rules)) problems.push(`строка «${line.text}» не помещается в блок «${b.id}»`);
        });
    });
    segmentsOf(drawing).forEach(s =>
    {
        if (!inside(...s.a) || !inside(...s.b))
            problems.push(`линия ${s.edge} (${s.role}) выходит за границы схемы`);
        if (!isVertical(s) && !isHorizontal(s))
            problems.push(`линия ${s.edge} (${s.role}): наклонный отрезок`);
        if (Math.abs(s.a[0] - s.b[0]) + Math.abs(s.a[1] - s.b[1]) < EPS)
            problems.push(`линия ${s.edge} (${s.role}): отрезок нулевой длины`);
    });
    drawing.labels.forEach(label =>
    {
        const box = labelBox(label, rules);

        if (!inside(box.x, box.y) || !inside(box.x + box.width, box.y + box.height))
            problems.push(`подпись «${label.text}» выходит за границы схемы`);
    });
    return problems.concat(attachmentProblems(drawing));
}

// После ручного сдвига перекрытие блоков допустимо
function overlapProblems(drawing, rules)
{
    const problems = [];
    const segments = segmentsOf(drawing);

    drawing.blocks.forEach((b, i) => drawing.blocks.slice(i + 1).forEach(q =>
    {
        if (rectsOverlap(b, q)) problems.push(`блоки «${b.id}» и «${q.id}» перекрываются`);
    }));
    segments.forEach((s, i) =>
    {
        drawing.blocks.forEach(b =>
        {
            if (crossesInterior(s, b)) problems.push(`линия ${s.edge} (${s.role}) проходит через блок «${b.id}»`);
        });
        segments.slice(i + 1).forEach(t =>
        {
            let shared = 0;

            if (isVertical(s) && isVertical(t) && Math.abs(s.a[0] - t.a[0]) < EPS)
                shared = overlapLength(s.a[1], s.b[1], t.a[1], t.b[1]);
            else if (isHorizontal(s) && isHorizontal(t) && Math.abs(s.a[1] - t.a[1]) < EPS)
                shared = overlapLength(s.a[0], s.b[0], t.a[0], t.b[0]);
            if (shared > 0.5)
                problems.push(`линии ${s.edge} (${s.role}) и ${t.edge} (${t.role}) накладываются`);
        });
    });
    drawing.labels.forEach(label =>
    {
        const box = labelBox(label, rules);

        drawing.blocks.forEach(b =>
        {
            if (rectsOverlap(box, b)) problems.push(`подпись «${label.text}» заходит на блок «${b.id}»`);
        });
    });
    return problems;
}

function drawingProblems(drawing, rules)
{
    return shapeProblems(drawing, rules).concat(overlapProblems(drawing, rules));
}

module.exports = { drawingProblems, shapeProblems, overlapProblems, attachmentProblems, segmentsOf, EPS };
