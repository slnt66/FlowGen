"use strict";

(function ()
{
    async function copyText(text)
    {
        let copied = false;

        try
        {
            await navigator.clipboard.writeText(text);
            copied = true;
        }
        catch (error)
        {
            const area = document.createElement("textarea");

            area.value = text;
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.append(area);
            area.select();
            copied = document.execCommand("copy");
            area.remove();
        }
        return copied;
    }

    function sizeText(text)
    {
        const bytes = new TextEncoder().encode(text).length;
        const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
        const size  = bytes < 1024 ? `${bytes} Б` : `${(bytes / 1024).toFixed(1).replace(".", ",")} КБ`;

        return `${size} · строк: ${lines}`;
    }

    function create(dialog, handlers)
    {
        const form    = dialog.querySelector("form");
        const name    = dialog.querySelector("[data-field=name]");
        const size    = dialog.querySelector("[data-field=size]");
        const code    = dialog.querySelector("[data-field=text]");
        const actions = dialog.querySelectorAll("[data-action=save], [data-action=copy]");

        function chosen()
        {
            return form.elements.kind.value;
        }

        function preview()
        {
            const made = handlers.onPreview(chosen());
            const ok   = made.problem === undefined;

            name.textContent = ok ? made.name : "";
            size.textContent = ok ? sizeText(made.text) : "";
            code.textContent = ok ? made.text : made.problem;
            code.classList.toggle("is-problem", !ok);
            code.scrollTop = 0;
            actions.forEach(button => { button.disabled = !ok; });
        }

        form.addEventListener("change", preview);
        dialog.querySelector("[data-action=save]").addEventListener("click", async () =>
        {
            dialog.close();
            await handlers.onSave(chosen());
        });
        dialog.querySelector("[data-action=copy]").addEventListener("click", async () =>
        {
            dialog.close();
            await handlers.onCopy(chosen());
        });
        dialog.querySelectorAll("[data-action=cancel]").forEach(button =>
            button.addEventListener("click", () => dialog.close()));

        function open(hasChart)
        {
            form.querySelectorAll("[data-needs=chart]").forEach(input => { input.disabled = !hasChart; });
            if (!hasChart)
                form.elements.kind.value = "tex-all";
            preview();
            dialog.showModal();
        }

        return { open };
    }

    globalThis.FlowExportDialog = { create, copyText };
})();
