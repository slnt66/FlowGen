#ifndef JSON_WRITER_H
#define JSON_WRITER_H

/*
 * json_writer — запись дерева в JSON (формат flowchart-ir, версия 1).
 * Пишет в уже открытый поток; файлы не открывает и память не выделяет.
 */

#include <stdio.h>
#include "model.h"

#define JSON_FORMAT_NAME    "flowchart-ir"
#define JSON_FORMAT_VERSION 1

/* Записывает program целиком (поле "source" — program->source_name).
 * 0 — успех; -1 — ошибка записи в поток. */
int json_write_program(FILE *out, const Program *program);

/* Записывает s как строку JSON в кавычках с экранированием:
 * "  \  и управляющие символы экранируются; байты >= 0x80 (UTF-8) пишутся как есть.
 * s == NULL записывается как null. 0 — успех; -1 — ошибка записи. */
int json_write_string(FILE *out, const char *s);

#endif /* JSON_WRITER_H */
