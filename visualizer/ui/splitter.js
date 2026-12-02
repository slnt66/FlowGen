"use strict";

(function ()
{
    const KEY_STEP = 20;

    function create(handle, panel, options)
    {
        let drag = null;

        function clamp(width)
        {
            return Math.round(Math.min(Math.max(width, options.min), window.innerWidth * options.maxShare));
        }

        handle.addEventListener("pointerdown", event =>
        {
            if (event.button === 0)
            {
                event.preventDefault();
                drag = { startX: event.clientX, startWidth: panel.getBoundingClientRect().width, width: null };
                handle.setPointerCapture(event.pointerId);
                document.body.classList.add("is-resizing");
            }
        });
        handle.addEventListener("pointermove", event =>
        {
            if (drag !== null)
            {
                drag.width = clamp(drag.startWidth + event.clientX - drag.startX);
                options.onResize(drag.width);
            }
        });

        function finish()
        {
            if (drag !== null)
            {
                const done = drag;

                drag = null;
                document.body.classList.remove("is-resizing");
                if (done.width !== null)
                    options.onCommit(done.width);
            }
        }

        handle.addEventListener("pointerup", finish);
        handle.addEventListener("pointercancel", finish);
        handle.addEventListener("dblclick", () => options.onCommit(null));
        handle.addEventListener("keydown", event =>
        {
            const step = { ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP }[event.key];

            if (step !== undefined)
            {
                event.preventDefault();
                options.onCommit(clamp(panel.getBoundingClientRect().width + step));
            }
        });

        return { clamp };
    }

    globalThis.FlowSplitter = { create };
})();
