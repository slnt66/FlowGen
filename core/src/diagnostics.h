#ifndef DIAGNOSTICS_H
#define DIAGNOSTICS_H

/*
 * diagnostics — единый формат описания и печати ошибок и предупреждений.
 * Не зависит от других модулей ядра.
 *
 * Модули ядра описывают проблему (Diagnostic, WarningList) и возвращают её наверх;
 * печать (diag_print) вызывает только main. Память не выделяется (нет malloc).
 */

#include <stddef.h>  /* size_t */
#include <stdio.h>   /* FILE   */

#define DIAG_MESSAGE_MAX  256   /* длина сообщения в байтах, включая '\0' */
#define DIAG_NAME_MAX      64   /* длина имени функции в предупреждении   */
#define DIAG_WARNINGS_MAX  64   /* вместимость накопителя предупреждений  */

typedef enum { DIAG_ERROR, DIAG_WARNING } DiagLevel;

/* Ошибка: заполняется модулем, обнаружившим её, и возвращается наверх. */
typedef struct {
    int  line;                        /* строка исходника; 0 — не относится к строке */
    char message[DIAG_MESSAGE_MAX];   /* причина, без имени файла и строки           */
} Diagnostic;

/* Предупреждение: схема строится, но пользователь узнаёт о неточности. */
typedef struct {
    int  line;
    char function[DIAG_NAME_MAX];
    char message[DIAG_MESSAGE_MAX];
} Warning;

/* Накопитель предупреждений фиксированного размера (~20 КБ: в main объявлять static). */
typedef struct {
    Warning items[DIAG_WARNINGS_MAX];
    size_t  count;
    size_t  dropped;                  /* сколько предупреждений не поместилось */
} WarningList;

void diag_clear(Diagnostic *d);                                 /* line = 0, message = "" */
void diag_set  (Diagnostic *d, int line, const char *fmt, ...); /* формат как у printf; длинное
                                                                   сообщение обрезается по границе
                                                                   символа UTF-8 */

void warning_list_init(WarningList *list);
/* list == NULL — предупреждения отключены, вызов ничего не делает. */
void warning_add(WarningList *list, const char *function, int line, const char *fmt, ...);

/* Печать в формате компилятора:
 *   sum.c:13: ошибка в функции find: <message>
 *   sum.c:7: предупреждение в функции find: <message>
 *   sum.c: ошибка: <message>                    (function_name == NULL, line == 0) */
void diag_print(FILE *out, DiagLevel level, const char *source_name,
                const char *function_name, int line, const char *message);

#endif /* DIAGNOSTICS_H */
