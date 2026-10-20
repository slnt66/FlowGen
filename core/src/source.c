/*
 * Прототип: заглушка source.h — файл пока не читается.
 * Возвращает ошибку уровня файла, чтобы main можно было проверить уже сейчас.
 */

#include "source.h"

#include <stddef.h>

int source_load(SourceFile *src, const char *path, Diagnostic *err)
{
    (void)path;

    src->name   = NULL;
    src->text   = NULL;
    src->length = 0;

    diag_set(err, 0, "модуль source ещё не реализован в прототипе");
    return -1;
}

void source_free(SourceFile *src)
{
    (void)src;
}
