#ifndef SOURCE_H
#define SOURCE_H

/*
 * Загрузка исходного файла в память.
 * Читается в двоичном режиме: байты не изменяются, \r\n и BOM обрабатывает lexer.
 */

#include <stddef.h>
#include "diagnostics.h"

typedef struct
{
    char  *name;     // путь как передан, для сообщений
    char  *text;     // завершён '\0', но граница текста — length
    size_t length;
} SourceFile;

// 0 — успех; -1 — ошибка, причина в err, src пуст (все поля NULL / 0).
int  source_load(SourceFile *src, const char *path, Diagnostic *err);
void source_free(SourceFile *src);   // повторный вызов безопасен

#endif
