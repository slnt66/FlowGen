#ifndef SOURCE_H
#define SOURCE_H

/*
 * загрузка исходного файла в память
 * читается в двоичном режиме
 * текстовый режим Windows изменил бы \r\n и 0x1A
 */

#include <stddef.h>
#include "diagnostics.h"

typedef struct
{
    char  *name;     // путь к файлу для ошибок
    char  *text;     
    size_t length;
} SourceFile;

int  source_load(SourceFile *src, const char *path, Diagnostic *err);
void source_free(SourceFile *src); 

#endif
