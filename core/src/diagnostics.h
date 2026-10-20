#ifndef DIAGNOSTICS_H
#define DIAGNOSTICS_H

/*
 * Описание и печать ошибок и предупреждений.
 * Модули описывают проблему и возвращают её вызывающему; печатает только main.
 */

#include <stddef.h>
#include <stdio.h>

#define DIAG_MESSAGE_MAX  256   // в байтах, включая '\0'
#define DIAG_NAME_MAX      64
#define DIAG_WARNINGS_MAX  64

// Проверка аргументов формата компилятором; под MinGW — по правилам его printf.
#if defined(__MINGW32__)
#  define DIAG_PRINTF_LIKE(fmt_idx, first_arg) __attribute__((format(__MINGW_PRINTF_FORMAT, fmt_idx, first_arg)))
#elif defined(__GNUC__)
#  define DIAG_PRINTF_LIKE(fmt_idx, first_arg) __attribute__((format(printf, fmt_idx, first_arg)))
#else
#  define DIAG_PRINTF_LIKE(fmt_idx, first_arg)
#endif

typedef enum { DIAG_ERROR, DIAG_WARNING } DiagLevel;

typedef struct
{
    int  line;                        // 0 — ошибка не относится к строке
    char message[DIAG_MESSAGE_MAX];
} Diagnostic;

typedef struct
{
    int  line;
    char function[DIAG_NAME_MAX];
    char message[DIAG_MESSAGE_MAX];
} Warning;

// Фиксированного размера (~20 КБ): в main объявлять static.
typedef struct
{
    Warning items[DIAG_WARNINGS_MAX];
    size_t  count;
    size_t  dropped;                  // сколько не поместилось
} WarningList;

void diag_clear(Diagnostic *d);
// Длинное сообщение обрезается по границе символа UTF-8.
void diag_set  (Diagnostic *d, int line, const char *fmt, ...) DIAG_PRINTF_LIKE(3, 4);

void warning_list_init(WarningList *list);
// list == NULL — предупреждения отключены, вызов ничего не делает.
void warning_add(WarningList *list, const char *function, int line, const char *fmt, ...)
     DIAG_PRINTF_LIKE(4, 5);

// Формат строки как у компилятора: "sum.c:13: ошибка в функции find: <message>".
void diag_print(FILE *out, DiagLevel level, const char *source_name,
                const char *function_name, int line, const char *message);

#endif
