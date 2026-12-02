"use strict";

(function ()
{
    const HISTORY_MAX = 100;

    function empty()
    {
        return { past: [], future: [] };
    }

    // Новая правка сбрасывает возможность повтора
    function record(history, edits)
    {
        return { past: [...history.past, edits].slice(-HISTORY_MAX), future: [] };
    }

    function undo(history, edits)
    {
        let result = null;

        if (history.past.length > 0)
        {
            result = {
                history: { past: history.past.slice(0, -1), future: [edits, ...history.future] },
                edits:   history.past[history.past.length - 1]
            };
        }
        return result;
    }

    function redo(history, edits)
    {
        let result = null;

        if (history.future.length > 0)
        {
            result = {
                history: { past: [...history.past, edits], future: history.future.slice(1) },
                edits:   history.future[0]
            };
        }
        return result;
    }

    globalThis.FlowHistory = { empty, record, undo, redo, HISTORY_MAX };
})();
