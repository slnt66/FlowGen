"use strict";

(function ()
{
    const GAP          = 16;
    const SIZE_MIN     = 20;
    const SIZE_MAX     = 2000;

    const KIND_NAMES = {
        process: "Процесс", decl: "Объявление", call: "Подпрограмма", io: "Ввод-вывод", if: "Решение",
        while: "Цикл while", for: "Цикл for"
    };

    function kindName(selected)
    {
        let name = KIND_NAMES[selected.kind] ?? "Блок";

        if (selected.id === "start")
            name = "Начало";
        else if (selected.id === "end")
            name = "Конец";
        return name;
    }

    function linesText(lines)
    {
        let text = "";

        if (lines !== null && lines.from !== lines.to)
            text = `строки ${lines.from}–${lines.to}`;
        else if (lines !== null)
            text = `строка ${lines.from}`;
        return text;
    }

    function create(box, handlers)
    {
        const title  = box.querySelector("[data-field=kind]");
        const where  = box.querySelector("[data-field=lines]");
        const text   = box.querySelector("[data-field=text]");
        const width  = box.querySelector("[data-field=width]");
        const height = box.querySelector("[data-field=height]");
        const reset  = box.querySelector("[data-field=reset]");
        const remove = box.querySelector("[data-field=remove]");
        let   current = null;

        function commitText()
        {
            if (current !== null)
            {
                const value = text.value.trim();
                const same  = value === "" || value === current.originalText;

                if (value !== current.title || same)
                    handlers.onEdit(current.id, { text: same ? null : value });
            }
        }

        function commitSize(input, field)
        {
            const value = Math.round(Number(input.value));

            if (current !== null && Number.isFinite(value) && value >= SIZE_MIN && value <= SIZE_MAX
                && value !== current[field])
                handlers.onEdit(current.id, { [field]: value });
            else if (current !== null)
                input.value = String(Math.round(current[field]));
        }

        [[text, commitText], [width, () => commitSize(width, "width")], [height, () => commitSize(height, "height")]]
            .forEach(([input, commit]) =>
            {
                input.addEventListener("change", commit);
                input.addEventListener("keydown", event =>
                {
                    if (event.key === "Enter")
                        input.blur();
                    else if (event.key === "Escape")
                        handlers.onClose();
                });
            });
        reset.addEventListener("click", () =>
        {
            if (current !== null)
                handlers.onReset(current.id);
        });

        remove.addEventListener("click", () =>
        {
            if (current !== null && current.canRemove)
                handlers.onEdit(current.id, { removed: true });
        });

        // Не перезаписываем поле, пока в нём печатают
        function fill(input, value, force)
        {
            if (force || document.activeElement !== input)
                input.value = value;
        }

        function place(rect)
        {
            const holder = box.parentElement;
            const w      = box.offsetWidth;
            const h      = box.offsetHeight;
            const right  = rect.left + rect.width + GAP;
            const left   = rect.left - GAP - w;
            const below  = rect.top + rect.height + GAP;
            const clampX = x => Math.min(Math.max(GAP, x), holder.clientWidth - w - GAP);
            const clampY = y => Math.min(Math.max(GAP, y), holder.clientHeight - h - GAP);
            let   spot   = { x: clampX(rect.left + rect.width / 2 - w / 2), y: clampY(rect.top - GAP - h) };

            if (right + w <= holder.clientWidth - GAP)
                spot = { x: right, y: clampY(rect.top + rect.height / 2 - h / 2) };
            else if (left >= GAP)
                spot = { x: left, y: clampY(rect.top + rect.height / 2 - h / 2) };
            else if (below + h <= holder.clientHeight - GAP)
                spot = { x: clampX(rect.left + rect.width / 2 - w / 2), y: below };
            box.style.left = `${spot.x}px`;
            box.style.top  = `${spot.y}px`;
        }

        function show(selected, rect)
        {
            const other = current === null || selected === null || current.id !== selected.id;

            current = selected;
            box.hidden = selected === null || rect === null;
            if (!box.hidden)
            {
                if (other)
                    box.classList.remove("is-appearing");
                title.textContent = kindName(selected);
                where.textContent = linesText(selected.lines);
                fill(text, selected.title, other);
                fill(width, String(Math.round(selected.width)), other);
                fill(height, String(Math.round(selected.height)), other);
                reset.disabled = !selected.edited;
                remove.disabled = !selected.canRemove;
                remove.title = selected.canRemove ? "Удалить блок" : "Удаление недоступно для этого блока";
                place(rect);
                if (other)
                {
                    void box.offsetWidth;
                    box.classList.add("is-appearing");
                }
            }
        }

        return { show, contains: node => box.contains(node) };
    }

    globalThis.FlowInspector = { create };
})();
