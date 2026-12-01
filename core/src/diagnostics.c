/* 
    описание и печать ошибок и предупреждений 
*/

#include "diagnostics.h"

#include <stdarg.h>
#include <string.h>

// локальные функции для корректной обрезки сообщений 
//(в случае если не хватило места могли быть битые символы)

//------
static int is_utf8_continuation(unsigned char c)
{
    return (c & 0xC0) == 0x80;
}

static size_t utf8_char_length(unsigned char c)
{
    size_t length = 1;

    if ((c & 0xE0) == 0xC0)
        length = 2;
    else if ((c & 0xF0) == 0xE0)
        length = 3;
    else if ((c & 0xF8) == 0xF0)
        length = 4;
    return length; //байт
}

static void utf8_trim_tail(char *s)
{
    size_t length = strlen(s);
    size_t lead   = length;

    while (lead > 0 && is_utf8_continuation((unsigned char)s[lead - 1]))
        lead--;

    if (lead > 0)
    {
        lead--;
        if (lead + utf8_char_length((unsigned char)s[lead]) > length) s[lead] = '\0';
    }
}

static void format_message(char *buf, size_t size, const char *fmt, va_list args)
{
    int written = vsnprintf(buf, size, fmt, args);

    if (written < 0)
        buf[0] = '\0';
    else if ((size_t)written >= size)
        utf8_trim_tail(buf);
}

//------

void diag_clear(Diagnostic *d)
{
    d->line       = 0;
    d->message[0] = '\0';
}

void diag_set(Diagnostic *d, int line, const char *fmt, ...)
{
    va_list args;

    d->line = line;
    va_start(args, fmt);
    format_message(d->message, sizeof d->message, fmt, args);
    va_end(args);
}

void warning_list_init(WarningList *list)
{
    list->count   = 0;
    list->dropped = 0;
}

void warning_add(WarningList *list, const char *function, int line, const char *fmt, ...)
{
    if (list != NULL && list->count == DIAG_WARNINGS_MAX)
    {
        list->dropped++;
    }
    else if (list != NULL)
    {
        Warning *w = &list->items[list->count];
        va_list  args;

        w->line = line;
        snprintf(w->function, sizeof w->function, "%s", function != NULL ? function : "");
        if (strlen(w->function) == sizeof w->function - 1) utf8_trim_tail(w->function);

        va_start(args, fmt);
        format_message(w->message, sizeof w->message, fmt, args);
        va_end(args);

        list->count++;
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
    fprintf(out, ": %s", what);
    if (function_name != NULL) fprintf(out, " в функции %s", function_name);
    fprintf(out, ": %s\n", message);
}
