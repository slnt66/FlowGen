#ifndef JSON_WRITER_H
#define JSON_WRITER_H

#include <stdio.h>
#include "model.h"

#define JSON_FORMAT_NAME    "flowchart-ir"
#define JSON_FORMAT_VERSION 2

// Обе функции пишут в открытый поток
// Возвращают 0 при успехе и -1 при ошибке записи
int json_write_program(FILE *out, const Program *program);

// Для NULL пишет null без кавычек
int json_write_string(FILE *out, const char *s);

#endif
