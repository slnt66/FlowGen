"use strict";

(function ()
{
    const LAYOUT_FIELDS = ["text", "width", "height", "removed"];
    const OFFSET_FIELDS = ["dx", "dy"];
    const EDIT_FIELDS   = [...LAYOUT_FIELDS, ...OFFSET_FIELDS];

    // Привязываем правку к исходному тексту узла
    function nodeSource(node)
    {
        let source = typeof node.text === "string" ? node.text : "";

        if (node.kind === "for")
            source = `${node.init};${node.cond};${node.step}`;
        else if (typeof node.cond === "string")
            source = node.cond;
        return source;
    }

    function identity(fn, id)
    {
        const node   = FlowCodeMap.nodeAt(fn, id);
        let   result = null;

        if (id === "start")
            result = { kind: "terminator", source: fn.signature };
        else if (id === "end")
            result = { kind: "terminator", source: fn.return ?? "" };
        else if (node !== null)
            result = { kind: node.kind, source: nodeSource(node) };
        return result;
    }

    function canRemove(fn, id)
    {
        return FlowCodeMap.nodeAt(fn, id) !== null;
    }

    function applies(fn, id, edit)
    {
        const now = identity(fn, id);

        return now !== null && now.kind === edit.kind && now.source === edit.source
               && (edit.removed !== true || canRemove(fn, id));
    }

    function pick(edit, fields)
    {
        const part = {};

        fields.filter(key => Object.hasOwn(edit, key)).forEach(key => { part[key] = edit[key]; });
        return part;
    }

    function split(fn, edits)
    {
        const result = { layoutEdits: {}, offsets: {}, unapplied: [] };

        Object.keys(edits ?? {}).forEach(id =>
        {
            const edit = edits[id];

            if (!applies(fn, id, edit))
                result.unapplied.push(id);
            else
            {
                const sized = pick(edit, LAYOUT_FIELDS);
                const moved = pick(edit, OFFSET_FIELDS);

                if (Object.keys(sized).length > 0) result.layoutEdits[id] = sized;
                if (Object.keys(moved).length > 0) result.offsets[id] = moved;
            }
        });
        return result;
    }

    // Сначала перестраиваем схему, затем сдвигаем блоки
    function drawFunction(fn, edits, rules)
    {
        const parts = split(fn, edits);

        return FlowAdjust.applyOffsets(FlowLayout.layoutFunction(fn, rules, parts.layoutEdits), parts.offsets, rules);
    }

    function patch(fn, edits, id, change)
    {
        const now    = identity(fn, id);
        const result = { ...(edits ?? {}) };

        if (now !== null && (change.removed !== true || canRemove(fn, id)))
        {
            const edit = { ...(result[id] ?? {}), kind: now.kind, source: now.source };

            EDIT_FIELDS.filter(key => Object.hasOwn(change, key)).forEach(key =>
            {
                if (change[key] === null)
                    delete edit[key];
                else
                    edit[key] = change[key];
            });
            if (EDIT_FIELDS.some(key => Object.hasOwn(edit, key)))
                result[id] = edit;
            else
                delete result[id];
        }
        return result;
    }

    function reset(edits, id)
    {
        const result = { ...(edits ?? {}) };

        delete result[id];
        return result;
    }

    globalThis.FlowEdits = { identity, canRemove, split, drawFunction, patch, reset };
})();
