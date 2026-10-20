#ifndef JSON_WRITER_H
#define JSON_WRITER_H

/*
 * Запись дерева в JSON в уже открытый поток.
 * Файлы не открывает и память не выделяет.
 */

#include <stdio.h>
#include "model.h"

#define JSON_FORMAT_NAME    "flowchart-ir"
#define JSON_FORMAT_VERSION 1

// 0 — успех; -1 — ошибка записи.
int json_write_program(FILE *out, const Program *program);

// Строка в кавычках с экранированием; байты UTF-8 пишутся как есть; NULL — null.
int json_write_string(FILE *out, const char *s);

#endif
