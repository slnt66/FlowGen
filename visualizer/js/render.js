/*
 * Построение SVG по результату раскладки из layout.js.
 */
(function ()
{
    "use strict";

    const SVG_NS = "http://www.w3.org/2000/svg";
    const SLANT  = FlowLayout.IO_SLANT;   // раскладка заложила под скос место — берём ту же величину
    const BEVEL  = 16;   // срез углов шестиугольника
    const BAR    = 9;    // отступ боковых полос предопределённого процесса

    let markerCount = 0;   // id маркера стрелки должен быть уникален на всей странице

    function svgElement(name, attributes, parent)
    {
        const element = document.createElementNS(SVG_NS, name);

        Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
        if (parent) parent.appendChild(element);

        return element;
    }

    function pointList(points)
    {
        return points.map(([x, y]) => `${x},${y}`).join(" ");
    }

    function fitText(text, width)
    {
        const maxChars = Math.floor((width - FlowLayout.TEXT_PADDING) / FlowLayout.CHAR_WIDTH);

        return text.length > maxChars
               ? text.slice(0, Math.max(1, maxChars - 1)) + "…"
               : text;
    }

    // Рисует контур фигуры и возвращает ширину, доступную тексту внутри неё
    function drawOutline(group, shape)
    {
        const { x, y, width, height } = shape;
        let textWidth = width;

        if (shape.shape === "term")
        {
            svgElement("rect", { x, y, width, height, rx: height / 2 }, group);
        }
        else if (shape.shape === "call")
        {
            svgElement("rect", { x, y, width, height }, group);
            svgElement("line", { x1: x + BAR, y1: y, x2: x + BAR, y2: y + height }, group);
            svgElement("line", { x1: x + width - BAR, y1: y, x2: x + width - BAR, y2: y + height }, group);
        }
        else if (shape.shape === "io")
        {
            svgElement("polygon", {
                points: pointList([[x + SLANT, y], [x + width, y],
                                   [x + width - SLANT, y + height], [x, y + height]])
            }, group);
            textWidth = width - 2 * SLANT;
        }
        else if (shape.shape === "diamond")
        {
            svgElement("polygon", {
                points: pointList([[x + width / 2, y], [x + width, y + height / 2],
                                   [x + width / 2, y + height], [x, y + height / 2]])
            }, group);
            textWidth = width * 0.7;   // у ромба текст помещается только в средней части
        }
        else if (shape.shape === "hexagon")
        {
            svgElement("polygon", {
                points: pointList([[x + BEVEL, y], [x + width - BEVEL, y], [x + width, y + height / 2],
                                   [x + width - BEVEL, y + height], [x + BEVEL, y + height],
                                   [x, y + height / 2]])
            }, group);
            textWidth = width - 2 * BEVEL;
        }
        else
        {
            svgElement("rect", { x, y, width, height }, group);
        }
        return textWidth;
    }

    function drawShape(svg, shape)
    {
        if (shape.shape === "merge")
        {
            svgElement("circle", { cx: shape.x, cy: shape.y, r: 3, class: "dot" }, svg);
        }
        else
        {
            const group     = svgElement("g", { class: `blk blk-${shape.kind}` }, svg);
            const textWidth = drawOutline(group, shape);
            const label     = svgElement("text", {
                x: shape.x + shape.width / 2, y: shape.y + shape.height / 2, class: "label"
            }, group);

            label.textContent = fitText(shape.text, textWidth);
            svgElement("title", {}, group).textContent = shape.text;   // полный текст при наведении
        }
    }

    function addArrowMarker(svg)
    {
        const id     = `arrow${++markerCount}`;
        const defs   = svgElement("defs", {}, svg);
        const marker = svgElement("marker", {
            id, viewBox: "0 0 10 10", refX: 9, refY: 5,
            markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse"
        }, defs);

        svgElement("path", { d: "M0,0 L10,5 L0,10 z", class: "arrowhead" }, marker);
        return id;
    }

    function render(drawing, container)
    {
        const svg = svgElement("svg", {
            width: drawing.width, height: drawing.height,
            viewBox: `0 0 ${drawing.width} ${drawing.height}`, class: "chart"
        });
        const arrowId = addArrowMarker(svg);

        // Сначала линии, потом фигуры: концы линий прячутся под контурами блоков
        drawing.lines.forEach(line =>
        {
            const attributes = { points: pointList(line.points), class: "edge" };

            if (line.arrow) attributes["marker-end"] = `url(#${arrowId})`;
            svgElement("polyline", attributes, svg);
        });
        drawing.shapes.forEach(shape => drawShape(svg, shape));
        drawing.labels.forEach(label =>
        {
            svgElement("text", { x: label.x, y: label.y, class: "edge-label" }, svg).textContent = label.text;
        });

        container.appendChild(svg);
    }

    window.FlowRender = { render };
})();
