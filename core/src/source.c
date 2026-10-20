/*
 * Прототип: загрузка файла в память.
 * Упрощение: размер берётся через fseek/ftell, файлы больше 2 ГБ не поддерживаются.
 */

#include "source.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int source_load(SourceFile *src, const char *path, Diagnostic *err)
{
    int    rc       = 0;
    long   size     = -1;
    size_t name_len = strlen(path) + 1;

    src->name   = NULL;
    src->text   = NULL;
    src->length = 0;

    // "rb": в текстовом режиме Windows заменила бы \r\n и остановилась на байте 0x1A
    FILE *fp = fopen(path, "rb");

    if (fp == NULL)
    {
        diag_set(err, 0, "не удалось открыть файл");
        rc = -1;
    }
    else
    {
        if (fseek(fp, 0, SEEK_END) == 0) size = ftell(fp);
        if (size < 0 || fseek(fp, 0, SEEK_SET) != 0)
        {
            diag_set(err, 0, "не удалось прочитать файл");
            rc = -1;
        }
    }

    if (rc == 0)
    {
        src->name = malloc(name_len);
        src->text = malloc((size_t)size + 1);
        if (src->name == NULL || src->text == NULL)
        {
            diag_set(err, 0, "недостаточно памяти");
            rc = -1;
        }
    }

    if (rc == 0 && fread(src->text, 1, (size_t)size, fp) != (size_t)size)
    {
        diag_set(err, 0, "не удалось прочитать файл");
        rc = -1;
    }

    if (fp != NULL) fclose(fp);

    if (rc == 0)
    {
        memcpy(src->name, path, name_len);
        src->text[size] = '\0';
        src->length     = (size_t)size;
    }
    else
    {
        source_free(src);   // при ошибке src остаётся пустым
    }
    return rc;
}

void source_free(SourceFile *src)
{
    free(src->name);
    free(src->text);

    src->name   = NULL;
    src->text   = NULL;
    src->length = 0;
}
