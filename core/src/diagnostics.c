/*
 * Прототип: упрощённая реализация diagnostics.h.
 * Упрощение: длинное сообщение обрезается по байтам (vsnprintf),
 * без учёта границ символов UTF-8.
 */

#include "diagnostics.h"

#include <stdarg.h>

void diag_clear(Diagnostic *d)
{
    d->line       = 0;
    d->message[0] = '\0';
}

void diag_set(Diagnostic *d, int line, const char *fmt, ...)
{
    d->line = line;

    va_list ap;
    va_start(ap, fmt);
    vsnprintf(d->message, sizeof d->message, fmt, ap);
    va_end(ap);
}

void warning_list_init(WarningList *list)
{
    list->count   = 0;
    list->dropped = 0;
}

void warning_add(WarningList *list, const char *function, int line, const char *fmt, ...)
{
    if (list == NULL) return;   // предупреждения отключены

    if (list->count >= DIAG_WARNINGS_MAX)
    {
        list->dropped++;        // main сообщит, сколько не поместилось
        return;
    }

    Warning *w = &list->items[list->count++];
    w->line = line;
    snprintf(w->function, sizeof w->function, "%s", function != NULL ? function : "");

    va_list ap;
    va_start(ap, fmt);
    vsnprintf(w->message, sizeof w->message, fmt, ap);
    va_end(ap);
}

void diag_print(FILE *out, DiagLevel level, const char *source_name,
                const char *function_name, int line, const char *message)
{
    const char *what = level == DIAG_ERROR
                       ? "ошибка"
                       : "предупреждение";

    // Формат как у компилятора: редакторы распознают «файл:строка» как ссылку
    fputs(source_name, out);
    if (line > 0) fprintf(out, ":%d", line);

    if (function_name != NULL)
        fprintf(out, ": %s в функции %s: %s\n", what, function_name, message);
    else
        fprintf(out, ": %s: %s\n", what, message);
}
