"use strict";

(function ()
{
    function lineElement(number, pieces)
    {
        const row  = document.createElement("div");
        const num  = document.createElement("span");
        const text = document.createElement("span");

        row.className = "code-line";
        row.dataset.line = String(number);
        num.className = "code-num";
        num.textContent = String(number);
        text.className = "code-text";
        pieces.forEach(piece =>
        {
            const span = document.createElement("span");

            span.className = `tok-${piece.type}`;
            span.textContent = piece.text;
            text.append(span);
        });
        if (pieces.length === 0)
            text.textContent = " ";
        row.append(num, text);
        return row;
    }

    function create(container, handlers)
    {
        let shownKey  = undefined;
        let marked    = [];

        container.addEventListener("click", event =>
        {
            const row = event.target.closest(".code-line");

            if (row !== null)
                handlers.onLine(Number(row.dataset.line));
        });

        function setCode(code, emptyText)
        {
            const key = code ?? `\u0000${emptyText}`;

            if (key !== shownKey)
            {
                shownKey = key;
                marked = [];
                container.replaceChildren();
                if (code === null)
                {
                    const empty = document.createElement("div");

                    empty.className = "code-empty";
                    empty.textContent = emptyText;
                    container.append(empty);
                }
                else
                    container.append(...FlowHighlight.lines(code).map((pieces, i) => lineElement(i + 1, pieces)));
            }
        }

        function rowAt(line)
        {
            return container.querySelector(`.code-line[data-line="${line}"]`);
        }

        function mark(marks)
        {
            marked.forEach(row => row.classList.remove("is-marked", "is-error"));
            marked = [];
            if (marks !== null)
            {
                const cls = marks.level === "error" ? "is-error" : "is-marked";
                let   n   = marks.from;

                while (n <= marks.to)
                {
                    const row = rowAt(n);

                    if (row !== null)
                    {
                        row.classList.add(cls);
                        marked.push(row);
                    }
                    n++;
                }
            }
        }

        function reveal(line)
        {
            const row = rowAt(line);

            if (row !== null)
            {
                const top    = row.offsetTop;
                const bottom = top + row.offsetHeight;
                const view   = container.scrollTop;

                if (top < view || bottom > view + container.clientHeight)
                    container.scrollTo({ top: Math.max(0, top - container.clientHeight / 3), behavior: "smooth" });
            }
        }

        return { setCode, mark, reveal };
    }

    globalThis.FlowCodeView = { create };
})();
