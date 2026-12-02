"use strict";

(function ()
{
    const CHILDREN = { if: ["then", "else"], while: ["body"], for: ["body"] };

    function childFields(node)
    {
        return Object.hasOwn(CHILDREN, node.kind) ? CHILDREN[node.kind] : [];
    }

    // Путь вида body/1/then/0 ведёт к узлу через списки операторов
    function nodeAt(fn, id)
    {
        const parts = typeof id === "string" ? id.split("/") : [];
        let   ok    = parts.length >= 2 && parts.length % 2 === 0 && parts[0] === "body";
        let   list  = fn.body;
        let   node  = null;
        let   i     = 0;

        while (ok && i < parts.length)
        {
            if (i > 0)
            {
                ok   = childFields(node).includes(parts[i]);
                list = ok ? node[parts[i]] : [];
            }
            ok   = ok && /^\d+$/.test(parts[i + 1]) && Number(parts[i + 1]) < list.length;
            node = ok ? list[Number(parts[i + 1])] : null;
            i += 2;
        }
        return ok ? node : null;
    }

    function endLineOf(node)
    {
        return node.end_line ?? node.line;
    }

    function allNodes(nodes, basePath, out)
    {
        nodes.forEach((node, i) =>
        {
            const id = `${basePath}/${i}`;

            out.push({ id, node });
            childFields(node).forEach(field => allNodes(node[field], `${id}/${field}`, out));
        });
        return out;
    }

    function endOfFunction(fn)
    {
        return fn.return_line ?? fn.end_line ?? null;
    }

    function blockForLine(fn, line)
    {
        const items    = allNodes(fn.body, "body", []);
        const starting = items.find(item => item.node.line === line);
        const covering = items.filter(item => item.node.line <= line && line <= endLineOf(item.node));
        const endLines = [fn.return_line, fn.end_line].filter(n => Number.isInteger(n));
        let   id       = null;

        if (line === fn.line)
            id = "start";
        else if (starting !== undefined)
            id = starting.id;
        else if (covering.length > 0)
            id = covering[covering.length - 1].id;
        else if (endLines.includes(line))
            id = "end";
        return id;
    }

    function linesForBlock(fn, id)
    {
        const node  = nodeAt(fn, id);
        let   lines = null;

        if (id === "start")
            lines = { from: fn.line, to: fn.line };
        else if (id === "end" && endOfFunction(fn) !== null)
            lines = { from: endOfFunction(fn), to: fn.end_line ?? endOfFunction(fn) };
        else if (node !== null)
            lines = { from: node.line, to: endLineOf(node) };
        return lines;
    }

    globalThis.FlowCodeMap = { blockForLine, linesForBlock, nodeAt };
})();
