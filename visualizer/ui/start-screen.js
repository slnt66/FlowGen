"use strict";

(function ()
{
    const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября",
                    "октября", "ноября", "декабря"];

    function sameDay(a, b)
    {
        return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    }

    function whenText(savedAt, now)
    {
        const saved     = new Date(savedAt);
        const today     = new Date(now);
        const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
        const time      = `${String(saved.getHours()).padStart(2, "0")}:${String(saved.getMinutes()).padStart(2, "0")}`;
        let   day       = `${saved.getDate()} ${MONTHS[saved.getMonth()]}`;

        if (sameDay(saved, today))
            day = "сегодня";
        else if (sameDay(saved, yesterday))
            day = "вчера";
        else if (saved.getFullYear() !== today.getFullYear())
            day += ` ${saved.getFullYear()}`;
        return `${day}, ${time}`;
    }

    function describeResume(summary, now)
    {
        let result = null;

        if (summary !== null)
        {
            const parts = [summary.editCount > 0 ? FlowController.editsWord(summary.editCount) : "без правок"];

            if (Number.isFinite(summary.savedAt))
                parts.push(whenText(summary.savedAt, now));
            result = { file: summary.displayName, details: parts.join(" · ") };
        }
        return result;
    }

    function create(root, handlers)
    {
        const cards = {
            generate: root.querySelector("[data-action=generate]"),
            resume:   root.querySelector("[data-action=resume]"),
            json:     root.querySelector("[data-action=json]")
        };
        const field = name => root.querySelector(`[data-field=${name}]`);

        cards.generate.addEventListener("click", () => handlers.generate());
        cards.resume.addEventListener("click", () => handlers.resume());
        cards.json.addEventListener("click", () => handlers.openJson());
        root.querySelector("[data-action=theme]").addEventListener("click", () => handlers.theme());

        function update(screen, settings, now)
        {
            const resume = describeResume(screen.resume, now);
            const error  = screen.notices.find(n => n.level === "error" && !Number.isInteger(n.line));
            const core   = screen.mode !== "manual";

            cards.generate.disabled = !core || screen.busy;
            cards.generate.classList.toggle("is-busy", screen.busy);
            field("generate-text").textContent = core
                ? "Выберите файл .c — схемы построятся для каждой функции"
                : "В резервном режиме ядра нет: создайте JSON командой flowgen файл.c и откройте его";
            field("generate-key").textContent = screen.busy ? "строим схемы…" : core ? "Ctrl+O" : "недоступно";
            cards.resume.disabled = resume === null;
            field("resume-file").textContent = resume !== null ? resume.file : "пока нечего";
            field("resume-details").textContent = resume !== null ? resume.details : "откройте файл — работа сохранится";
            field("drop").textContent = core ? "или перетащите файл .c в окно" : "или перетащите файл .json в окно";
            field("error").textContent = error !== undefined ? error.text : "";
            field("error").hidden = error === undefined;
            root.dataset.theme = settings.theme;
        }

        return { update };
    }

    globalThis.FlowStartScreen = { create, describeResume, whenText };
})();
