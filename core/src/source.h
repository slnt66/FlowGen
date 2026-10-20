#ifndef SOURCE_H
#define SOURCE_H

/*
 * source — загрузка исходного файла в память.
 * Файл читается в двоичном режиме: байты не изменяются
 * (окончания строк \r\n и BOM обрабатывает lexer).
 */

#include <stddef.h>
#include "diagnostics.h"

typedef struct {
    char  *name;     /* путь к файлу (копия) — для сообщений и поля "source" в JSON */
    char  *text;     /* содержимое файла, завершённое '\0'                          */
    size_t length;   /* длина содержимого в байтах, без завершающего '\0'           */
} SourceFile;

/* 0 — успех; -1 — ошибка уровня файла (не открыт, не прочитан, нет памяти),
 * причина записана в err. При ошибке src остаётся пустым (все поля NULL / 0). */
int  source_load(SourceFile *src, const char *path, Diagnostic *err);
void source_free(SourceFile *src);   /* освобождает name и text; повторный вызов безопасен */

#endif /* SOURCE_H */
