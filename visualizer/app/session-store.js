"use strict";

(function ()
{
    const SESSION_FORMAT  = "flowgen-session";
    const SESSION_VERSION = 1;

    const isObject = v => typeof v === "object" && v !== null && !Array.isArray(v);

    function save(state, savedAt)
    {
        const file = state.file;

        return JSON.stringify({
            format:  SESSION_FORMAT,
            version: SESSION_VERSION,
            savedAt,
            file:    file === null ? null : {
                path: file.path, displayName: file.displayName, code: file.code,
                jsonText: file.jsonText, stderr: file.stderr, exitCode: file.exitCode
            },
            view:    state.view,
            edits:   state.edits
        });
    }

    function parse(text)
    {
        let data = null;

        try
        {
            data = JSON.parse(text);
        }
        catch (error)
        {
            data = null;
        }
        return isObject(data) && data.format === SESSION_FORMAT && data.version === SESSION_VERSION ? data : null;
    }

    function editsValid(edits)
    {
        return isObject(edits) && Object.values(edits).every(byId =>
            isObject(byId) && Object.values(byId).every(edit =>
                isObject(edit) && typeof edit.kind === "string" && typeof edit.source === "string"));
    }

    function load(text)
    {
        const data   = typeof text === "string" ? parse(text) : null;
        let   result = null;

        if (data !== null && isObject(data.view) && editsValid(data.edits))
        {
            const base = FlowActions.initial();

            if (data.file === null)
                result = base;
            else if (isObject(data.file))
            {
                const opened = FlowDocument.fromLoaded({ ...data.file, problem: null });

                if (opened.problem === null)
                {
                    const index = Number.isInteger(data.view.functionIndex)
                                  && data.view.functionIndex < opened.file.ir.functions.length
                                  ? data.view.functionIndex : 0;
                    const state = { ...base, file: opened.file, notices: opened.notices, edits: data.edits,
                                    view: { functionIndex: index, selectedId: data.view.selectedId ?? null, zoom: 1 } };

                    result = FlowActions.setZoom(state, data.view.zoom);
                }
            }
        }
        return result;
    }

    function summary(text)
    {
        const data   = typeof text === "string" ? parse(text) : null;
        let   result = null;

        if (data !== null && isObject(data.file) && typeof data.file.displayName === "string"
            && editsValid(data.edits))
        {
            result = {
                displayName: data.file.displayName,
                editCount:   Object.values(data.edits).reduce((n, byId) => n + Object.keys(byId).length, 0),
                savedAt:     Number.isFinite(data.savedAt) ? data.savedAt : null
            };
        }
        return result;
    }

    globalThis.FlowSession = { save, load, summary };
})();
