"use strict";

(function ()
{
    const ZOOM_MIN = 0.25;
    const ZOOM_MAX = 4;

    function initial()
    {
        return { file: null, view: { functionIndex: 0, selectedId: null, zoom: 1 }, edits: {},
                 history: FlowHistory.empty(), notices: [] };
    }

    function entryAt(state, index)
    {
        return state.file !== null && index >= 0 && index < state.file.ir.functions.length
               ? state.file.ir.functions[index]
               : null;
    }

    function currentEntry(state)
    {
        return entryAt(state, state.view.functionIndex);
    }

    function functionEdits(state, name)
    {
        return Object.hasOwn(state.edits, name) ? state.edits[name] : {};
    }

    function withFunctionEdits(edits, name, functionEdits)
    {
        const result = { ...edits };

        if (Object.keys(functionEdits).length > 0)
            result[name] = functionEdits;
        else
            delete result[name];
        return result;
    }

    function unappliedNotices(file, edits)
    {
        const count = Object.keys(edits).reduce((sum, name) =>
        {
            const entry = file.ir.functions.find(e => e.name === name && e.state === "ok");

            return sum + (entry === undefined
                          ? Object.keys(edits[name]).length
                          : FlowEdits.split(entry.fn, edits[name]).unapplied.length);
        }, 0);

        return count > 0 ? [{ level: "warning", text: `правок не применено: ${count} — блоки изменились в коде` }] : [];
    }

    function openDocument(state, loaded)
    {
        const opened = FlowDocument.fromLoaded(loaded);
        let   result = { ...state, notices: [{ level: "error", text: `файл не открыт: ${opened.problem}` }] };

        if (opened.problem === null)
        {
            result = { ...initial(), file: opened.file, notices: opened.notices,
                       view: { functionIndex: 0, selectedId: null, zoom: state.view.zoom } };
        }
        return result;
    }

    function refresh(state, loaded)
    {
        const opened = FlowDocument.fromLoaded(loaded);
        let   result = { ...state, notices: [{ level: "error", text: `файл не обновлён: ${opened.problem}` }] };

        if (opened.problem === null)
        {
            const oldEntry = currentEntry(state);
            const name     = oldEntry !== null ? oldEntry.name : null;
            const index    = Math.max(0, opened.file.ir.functions.findIndex(e => e.name === name));
            const newEntry = opened.file.ir.functions[index] ?? null;
            const keep     = sameBlock(oldEntry, newEntry, state.view.selectedId);

            result = {
                ...state,
                file:    opened.file,
                view:    { ...state.view, functionIndex: index, selectedId: keep ? state.view.selectedId : null },
                notices: [...opened.notices, ...unappliedNotices(opened.file, state.edits)]
            };
        }
        return result;
    }

    function sameBlock(oldEntry, newEntry, id)
    {
        let same = false;

        if (id !== null && oldEntry !== null && newEntry !== null && oldEntry.fn !== null && newEntry.fn !== null)
        {
            const before = FlowEdits.identity(oldEntry.fn, id);
            const after  = FlowEdits.identity(newEntry.fn, id);

            same = before !== null && after !== null && before.kind === after.kind && before.source === after.source;
        }
        return same;
    }

    function selectFunction(state, index)
    {
        let result = state;

        if (entryAt(state, index) !== null)
            result = { ...state, view: { ...state.view, functionIndex: index, selectedId: null } };
        return result;
    }

    function selectBlock(state, id)
    {
        return { ...state, view: { ...state.view, selectedId: id } };
    }

    function selectLine(state, line)
    {
        const index = state.file !== null ? FlowDocument.functionAtLine(state.file.ir, line) : -1;
        const entry = entryAt(state, index);
        let   result = state;

        if (entry !== null)
        {
            const id = entry.fn !== null && entry.state === "ok" ? FlowCodeMap.blockForLine(entry.fn, line) : null;

            result = { ...state, view: { ...state.view, functionIndex: index, selectedId: id } };
        }
        return result;
    }

    function changeEdits(state, makeEdits)
    {
        const entry  = currentEntry(state);
        let   result = state;

        if (entry !== null && entry.state === "ok")
        {
            const before = functionEdits(state, entry.name);
            const after  = makeEdits(entry.fn, before);

            if (JSON.stringify(before) !== JSON.stringify(after))
            {
                result = { ...state, edits: withFunctionEdits(state.edits, entry.name, after),
                           history: FlowHistory.record(state.history, state.edits) };
            }
        }
        return result;
    }

    function editBlock(state, id, patch)
    {
        return changeEdits(state, (fn, edits) => FlowEdits.patch(fn, edits, id, patch));
    }

    function resetBlock(state, id)
    {
        return changeEdits(state, (fn, edits) => FlowEdits.reset(edits, id));
    }

    function resetFunction(state)
    {
        return changeEdits(state, () => ({}));
    }

    function undo(state)
    {
        const step = FlowHistory.undo(state.history, state.edits);

        return step === null ? state : { ...state, history: step.history, edits: step.edits };
    }

    function redo(state)
    {
        const step = FlowHistory.redo(state.history, state.edits);

        return step === null ? state : { ...state, history: step.history, edits: step.edits };
    }

    function setZoom(state, zoom)
    {
        const clamped = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number.isFinite(zoom) ? zoom : 1));

        return { ...state, view: { ...state.view, zoom: clamped } };
    }

    function dismissNotices(state)
    {
        return { ...state, notices: [] };
    }

    function currentDrawing(state, rules)
    {
        const entry  = currentEntry(state);
        const result = { drawing: null, problem: null };

        if (entry !== null && entry.state === "ok")
        {
            try
            {
                result.drawing = FlowEdits.drawFunction(entry.fn, functionEdits(state, entry.name), rules);
            }
            catch (error)
            {
                result.problem = `ошибка визуализатора: ${error.message}`;
            }
        }
        return result;
    }

    globalThis.FlowActions = {
        initial, currentEntry, currentDrawing, functionEdits,
        openDocument, refresh, selectFunction, selectBlock, selectLine,
        editBlock, resetBlock, resetFunction, undo, redo, setZoom, dismissNotices,
        ZOOM_MIN, ZOOM_MAX
    };
})();
