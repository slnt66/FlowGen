/*
 * Выбор JSON-файла, проверка формата и вывод схем всех функций на страницу.
 */
(function ()
{
    "use strict";

    const SUPPORTED_FORMAT  = "flowchart-ir";
    const SUPPORTED_VERSION = 1;

    const output = document.getElementById("output");
    const status = document.getElementById("status");

    function addElement(tag, className, text, parent)
    {
        const element = document.createElement(tag);

        if (className) element.className = className;
        if (text != null) element.textContent = text;
        (parent || output).appendChild(element);

        return element;
    }

    function setStatus(text, isError)
    {
        status.textContent = text;
        status.className   = isError ? "status bad" : "status";
    }

    // Причина, по которой файл нельзя показать; null — файл подходит
    function formatProblem(data)
    {
        let problem = null;

        if (data === null || typeof data !== "object" || data.format !== SUPPORTED_FORMAT)
            problem = "Это не файл flowgen: поле format отсутствует или неверно.";
        else if (data.version !== SUPPORTED_VERSION)
            problem = `Версия формата ${data.version} не поддерживается (ожидается ${SUPPORTED_VERSION}).`;

        return problem;
    }

    // Ошибка в одной схеме не должна мешать показать остальные
    function drawChart(fn, card)
    {
        const box = addElement("div", "chart-box", null, card);

        try
        {
            FlowRender.render(FlowLayout.layoutFunction(fn), box);
        }
        catch (error)
        {
            addElement("p", "error", `Ошибка визуализатора: ${error.message}`, card);
        }
    }

    function showFunction(fn)
    {
        const isError = fn.status === "error";
        const card    = addElement("section", isError ? "card card-error" : "card");
        const title   = addElement("h2", null, fn.name, card);

        addElement("span", "line", ` строка ${fn.line}`, title);

        if (isError)
            addElement("p", "error", `Схема не построена. Строка ${fn.error.line}: ${fn.error.message}`, card);
        else
            drawChart(fn, card);
    }

    function showDocument(data)
    {
        const problem = formatProblem(data);

        output.textContent = "";

        if (problem !== null)
        {
            setStatus(problem, true);
        }
        else
        {
            const functions = data.functions || [];
            const built     = functions.filter(fn => fn.status === "ok").length;

            setStatus(`${data.source} — функций: ${functions.length}, схем: ${built}`, false);
            functions.forEach(showFunction);
        }
    }

    function showText(text)
    {
        let data   = null;
        let parsed = false;

        try
        {
            data   = JSON.parse(text);
            parsed = true;
        }
        catch (error)
        {
            output.textContent = "";
            setStatus(`Не удалось прочитать JSON: ${error.message}`, true);
        }

        if (parsed) showDocument(data);
    }

    function onFileChosen(event)
    {
        const input = event.target;
        const file  = input.files[0];

        if (file)
        {
            const reader = new FileReader();   // fetch со страницы file:// браузеры блокируют

            reader.onload = () => showText(reader.result);
            reader.readAsText(file, "utf-8");
        }
        input.value = "";   // иначе повторный выбор того же файла (после пересборки JSON) не сработает
    }

    document.getElementById("file").addEventListener("change", onFileChosen);
})();
