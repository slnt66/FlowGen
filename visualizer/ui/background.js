"use strict";

(function ()
{
    const SVG_NS  = "http://www.w3.org/2000/svg";
    const CORNERS = ["top-left", "bottom-right", "top-right", "bottom-left"];
    const SIMPLE  = ["process", "process", "process", "io", "call"];

    function between(random, from, to)
    {
        return from + Math.floor(random() * (to - from + 1));
    }

    function sequence(random, budget, depth)
    {
        const nodes = [];
        const count = between(random, 1, depth === 0 ? 3 : 2);

        while (nodes.length < count && budget.left > 0)
        {
            const roll = random();
            let   node = { kind: SIMPLE[between(random, 0, SIMPLE.length - 1)], line: 1, text: "" };

            budget.left--;
            if (depth < 2 && roll < 0.22)
                node = { kind: "if", line: 1, cond: "", then: sequence(random, budget, depth + 1),
                         else: random() < 0.5 ? [] : sequence(random, budget, depth + 1) };
            else if (depth < 2 && roll < 0.36)
                node = { kind: "while", line: 1, cond: "", body: sequence(random, budget, depth + 1) };
            else if (depth < 2 && roll < 0.5)
                node = { kind: "for", line: 1, init: "", cond: "", step: "", body: sequence(random, budget, depth + 1) };
            nodes.push(node);
        }
        return nodes;
    }

    function randomFunction(random)
    {
        return { name: "", signature: "", line: 1, body: sequence(random, { left: between(random, 3, 6) }, 0) };
    }

    function num(value)
    {
        return String(Math.round(value * 10) / 10);
    }

    function rectPath(item)
    {
        const r = Math.min(item.rx, item.width / 2, item.height / 2);
        const w = item.width - 2 * r;
        const h = item.height - 2 * r;
        const arc = (dx, dy) => (r > 0 ? `a${num(r)} ${num(r)} 0 0 1 ${num(dx)} ${num(dy)}` : "");

        return `M${num(item.x + r)} ${num(item.y)}h${num(w)}${arc(r, r)}v${num(h)}${arc(-r, r)}`
               + `h${num(-w)}${arc(-r, -r)}v${num(-h)}${arc(r, -r)}z`;
    }

    function primitivePath(item)
    {
        let path = "";

        if (item.type === "rect")
            path = rectPath(item);
        else if (item.type === "line")
            path = `M${num(item.from[0])} ${num(item.from[1])}L${num(item.to[0])} ${num(item.to[1])}`;
        else
            path = `M${item.points.map(([x, y]) => `${num(x)} ${num(y)}`).join("L")}z`;
        return path;
    }

    function outlinePath(drawing, rules)
    {
        const blocks = drawing.blocks.map(block => ({
            top:  block.y,
            path: FlowShapes.outline(block.shape, block, rules.shapes[block.shape]).map(primitivePath).join("")
        }));
        const edges = drawing.edges.map(edge => ({
            top:  Math.min(...edge.points.map(point => point[1])),
            path: `M${edge.points.map(([x, y]) => `${num(x)} ${num(y)}`).join("L")}`
        }));

        return [...blocks, ...edges].sort((a, b) => a.top - b.top).map(part => part.path).join("");
    }

    function randomChart(random, rules)
    {
        const drawing = FlowLayout.layoutFunction(randomFunction(random), rules, {});

        return { width: drawing.width, height: drawing.height, path: outlinePath(drawing, rules) };
    }

    function svgElement(tag, attributes)
    {
        const node = document.createElementNS(SVG_NS, tag);

        Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value)));
        return node;
    }

    function goldGradient(id, shine)
    {
        const gradient = svgElement("linearGradient", { id, gradientUnits: "userSpaceOnUse", x1: 0, y1: 0,
                                                        x2: 420, y2: 260, spreadMethod: "reflect" });
        const stops    = [["0", "--gold-1"], ["0.22", "--gold-2"], ["0.42", "--gold-3"], ["0.55", "--gold-4"],
                          ["0.78", "--gold-5"], ["1", "--gold-6"]];

        stops.forEach(([offset, color]) =>
            gradient.append(svgElement("stop", { offset, style: `stop-color: var(${color})` })));
        gradient.append(svgElement("animateTransform", { attributeName: "gradientTransform", type: "translate",
                                                         from: "-420 -260", to: "420 260", dur: shine,
                                                         repeatCount: "indefinite" }));
        return gradient;
    }

    function setChart(svg, path, chart)
    {
        svg.setAttribute("viewBox", `0 0 ${num(chart.width)} ${num(chart.height)}`);
        path.setAttribute("d", chart.path);
    }

    function create(container, rules)
    {
        const shine = getComputedStyle(container).getPropertyValue("--gold-shine").trim() || "7s";

        CORNERS.forEach((corner, i) =>
        {
            const svg  = svgElement("svg", { class: `gold-chart gold-${corner}`, preserveAspectRatio: "xMidYMin meet",
                                             "aria-hidden": "true" });
            const id   = `gold-${i}`;
            const path = svgElement("path", { class: "gold-path", pathLength: 1, fill: "none", stroke: `url(#${id})` });

            path.style.animationDelay = `calc(var(--bg-cycle) * ${i / CORNERS.length})`;
            path.addEventListener("animationiteration", () => setChart(svg, path, randomChart(Math.random, rules)));
            svg.append(svgElement("defs", {}), path);
            svg.firstChild.append(goldGradient(id, shine));
            setChart(svg, path, randomChart(Math.random, rules));
            container.append(svg);
        });
    }

    globalThis.FlowBackground = { create, randomFunction, outlinePath, randomChart };
})();
