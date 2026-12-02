"use strict";

(function ()
{
    const TOAST_MS = 2600;
    const LEVEL_NAMES = { error: "Ошибка", warning: "Предупреждение", info: "Сообщение" };

    function create(parts, handlers)
    {
        const status   = parts.status;
        const panel    = parts.panel;
        const list     = panel.querySelector("[data-field=list]");
        let   notices  = null;
        let   toastTimer = 0;

        panel.querySelector("[data-action=close]").addEventListener("click", () => { panel.hidden = true; });
        status.querySelector("[data-action=notices]").addEventListener("click", () =>
        {
            panel.hidden = !panel.hidden || notices === null || notices.length === 0;
        });
        status.querySelector("[data-action=reset-function]").addEventListener("click", () => handlers.onResetFunction());

        function noticeElement(notice)
        {
            const row   = document.createElement(Number.isInteger(notice.line) ? "button" : "div");
            const level = document.createElement("span");

            row.className = `notice notice-${notice.level}`;
            level.className = "notice-level";
            level.textContent = Number.isInteger(notice.line)
                                ? `${LEVEL_NAMES[notice.level] ?? ""}, строка ${notice.line}:`
                                : `${LEVEL_NAMES[notice.level] ?? ""}:`;
            row.append(level, " ", notice.text);
            if (Number.isInteger(notice.line))
            {
                row.type = "button";
                row.addEventListener("click", () => handlers.onLine(notice.line));
            }
            return row;
        }

        function showNotices(next)
        {
            if (next !== notices)
            {
                notices = next;
                list.replaceChildren(...next.map(noticeElement));
                panel.hidden = !next.some(n => n.level === "warning" || (n.level === "error" && !Number.isInteger(n.line)));
            }
        }

        function field(name, text)
        {
            status.querySelector(`[data-field=${name}]`).textContent = text;
        }

        function update(screen)
        {
            const s = screen.status;

            field("built", screen.file !== null ? `Схем построено: ${s.built} из ${s.total}` : "Файл не открыт");
            field("errors", `Ошибок: ${s.errors}`);
            field("warnings", `Предупреждений: ${s.warnings}`);
            field("edits", `Правок: ${s.edits}`);
            status.querySelector("[data-field=errors]").classList.toggle("is-bad", s.errors > 0);
            status.querySelector("[data-field=warnings]").classList.toggle("is-warn", s.warnings > 0);
            status.querySelector("[data-action=reset-function]").hidden = s.functionEdits === 0;
            showNotices(screen.notices);
        }

        function toast(text)
        {
            parts.toast.textContent = text;
            parts.toast.hidden = false;
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => { parts.toast.hidden = true; }, TOAST_MS);
        }

        function confirm(text)
        {
            const dialog = parts.confirm;

            dialog.querySelector("[data-field=text]").textContent = text;
            dialog.returnValue = "";
            dialog.showModal();
            return new Promise(resolve =>
            {
                dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true });
            });
        }

        return { update, toast, confirm };
    }

    globalThis.FlowMessages = { create };
})();
