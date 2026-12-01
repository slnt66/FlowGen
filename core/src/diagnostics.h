#ifndef DIAGNOSTICS_H
#define DIAGNOSTICS_H

/*
 * печать ошибок и предупреждений
 * модули описывают проблему и возвращают её вызывающему; печатает только main
*/

#include <stddef.h>
#include <stdio.h>

#define DIAG_MESSAGE_MAX  256   //байт
#define DIAG_NAME_MAX      64
#define DIAG_WARNINGS_MAX  64

// Отлов ошибок printf-подобных функций в компиляторах, поддерживающих атрибуты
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
    int  line;                        // 0 - не к строке
    char message[DIAG_MESSAGE_MAX];
} Diagnostic;

typedef struct
{
    int  line;
    char function[DIAG_NAME_MAX];
    char message[DIAG_MESSAGE_MAX];
} Warning;

typedef struct
{
    Warning items[DIAG_WARNINGS_MAX];
    size_t  count;
    size_t  dropped;                  // сколько не поместилось
} WarningList;

void diag_clear(Diagnostic *d);

void diag_set  (Diagnostic *d, int line, const char *fmt, ...) DIAG_PRINTF_LIKE(3, 4);

void warning_list_init(WarningList *list);

// list == NULL - предупреждения отключены, вызов ничего не делает
void warning_add(WarningList *list, const char *function, int line, const char *fmt, ...)
     DIAG_PRINTF_LIKE(4, 5);

void diag_print(FILE *out, DiagLevel level, const char *source_name,
                const char *function_name, int line, const char *message);

#endif
