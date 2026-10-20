/*
 * Прототип: описание и печать ошибок и предупреждений.
 */

#include "diagnostics.h"

#include <stdarg.h>

// vsnprintf обрезает по байтам и может разрезать многобайтовый символ UTF-8 —
// тогда в консоли и JSON появится битый символ. Отрезаем неполный хвост.
static void utf8_trim_tail(char *s, size_t len)
{
    if (len > 0)
    {
        size_t lead = len - 1;
        while (lead > 0 && ((unsigned char)s[lead] & 0xC0) == 0x80) lead--;

        unsigned char c    = (unsigned char)s[lead];
        size_t        need = c < 0x80           ? 1
                           : (c & 0xE0) == 0xC0 ? 2
                           : (c & 0xF0) == 0xE0 ? 3
                           :                      4;

        if (lead + need > len) s[lead] = '\0';
    }
}

static void format_message(char *buf, size_t size, const char *fmt, va_list ap)
{
    int n = vsnprintf(buf, size, fmt, ap);
    if (n >= 0 && (size_t)n >= size) utf8_trim_tail(buf, size - 1);
}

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
    format_message(d->message, sizeof d->message, fmt, ap);
    va_end(ap);
}

void warning_list_init(WarningList *list)
{
    list->count   = 0;
    list->dropped = 0;
}

void warning_add(WarningList *list, const char *function, int line, const char *fmt, ...)
{
    if (list != NULL && list->count >= DIAG_WARNINGS_MAX)
    {
        list->dropped++;
    }
    else if (list != NULL)
    {
        Warning *w = &list->items[list->count++];
        w->line = line;
        snprintf(w->function, sizeof w->function, "%s", function != NULL ? function : "");

        va_list ap;
        va_start(ap, fmt);
        format_message(w->message, sizeof w->message, fmt, ap);
        va_end(ap);
    }
}

void diag_print(FILE *out, DiagLevel level, const char *source_name,
                const char *function_name, int line, const char *message)
{
    const char *what = level == DIAG_ERROR
                       ? "ошибка"
                       : "предупреждение";

    fputs(source_name, out);
    if (line > 0) fprintf(out, ":%d", line);

    if (function_name != NULL)
        fprintf(out, ": %s в функции %s: %s\n", what, function_name, message);
    else
        fprintf(out, ": %s: %s\n", what, message);
}
