"use strict";

(function ()
{
    const MODE_NAMES = { dev: "режим разработки", manual: "резервный режим, без ядра" };

    function create(root, handlers)
    {
        const fileName = root.querySelector("[data-field=file]");
        const mode     = root.querySelector("[data-field=mode]");
        const buttons  = {};

        root.querySelectorAll("[data-action]").forEach(node =>
        {
            buttons[node.dataset.action] = node;
            node.addEventListener("click", () => handlers[node.dataset.action]());
        });

        function update(screen, ui)
        {
            const hasFile = screen.file !== null;

            fileName.textContent = hasFile ? screen.file.name : "файл не открыт";
            fileName.classList.toggle("is-empty", !hasFile);
            mode.textContent = MODE_NAMES[screen.mode] ?? "";
            mode.hidden = !Object.hasOwn(MODE_NAMES, screen.mode);
            buttons.refresh.disabled = !hasFile || screen.busy;
            buttons.undo.disabled = !screen.canUndo;
            buttons.redo.disabled = !screen.canRedo;
            buttons.export.disabled = screen.status.built === 0;
            buttons.refresh.classList.toggle("is-busy", screen.busy);
            buttons.grid.classList.toggle("is-on", ui.grid !== "none");
            buttons.grid.title = { dots: "Сетка: точки", cells: "Сетка: клетка", none: "Сетка выключена" }[ui.grid];
            buttons.theme.setAttribute("aria-label", ui.theme === "dark" ? "Светлая тема" : "Тёмная тема");
            buttons.theme.title = buttons.theme.getAttribute("aria-label");
            root.dataset.theme = ui.theme;
        }

        return { update };
    }

    globalThis.FlowToolbar = { create };
})();
