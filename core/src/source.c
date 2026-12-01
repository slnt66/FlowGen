/* загрузка исходного файла в память */

#include "source.h"

#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define READ_CHUNK 4096

#define ERR_OPEN   "не удалось открыть файл"
#define ERR_MALLOC "недостаточно памяти"
#define ERR_READ   "не удалось прочитать файл"


typedef enum { 
    READ_OK, 
    READ_FAILED, 
    READ_NO_MEMORY 
} ReadResult;

static ReadResult read_all(FILE *f, char **out_text, size_t *out_length)
{
    ReadResult r        = READ_OK;
    size_t     capacity = READ_CHUNK;
    size_t     length   = 0;
    bool       finished = false;
    char      *text     = malloc(capacity);

    if (text == NULL) r = READ_NO_MEMORY;

    while (r == READ_OK && !finished)
    {
        if (length + 1 == capacity)
        {
            char *bigger = realloc(text, capacity * 2);

            if (bigger == NULL)
                r = READ_NO_MEMORY;
            else
            {
                text      = bigger;
                capacity *= 2;
            }
        }
        else
        {
            size_t got = fread(text + length, 1, capacity - 1 - length, f);

            length  += got;
            finished = got == 0;
        }
    }

    if (r == READ_OK && ferror(f)) r = READ_FAILED;

    if (r == READ_OK)
    {
        text[length] = '\0';
        *out_text    = text;
        *out_length  = length;
    }
    else
    {
        free(text);
    }
    return r;
}

int source_load(SourceFile *src, const char *path, Diagnostic *err)
{
    int   rc   = 0;
    FILE *f    = fopen(path, "rb");   
    char *name = malloc(strlen(path) + 1);

    src->name   = NULL;
    src->text   = NULL;
    src->length = 0;

    if (f == NULL)
    {
        diag_set(err, 0, ERR_OPEN);
        rc = -1;
    }
    else if (name == NULL)
    {
        diag_set(err, 0, ERR_MALLOC);
        rc = -1;
    }
    else
    {
        ReadResult r = read_all(f, &src->text, &src->length);

        if (r == READ_NO_MEMORY)
        {
            diag_set(err, 0, ERR_MALLOC);
            rc = -1;
        }
        else if (r == READ_FAILED)
        {
            diag_set(err, 0, ERR_READ);
            rc = -1;
        }
    }

    if (f != NULL) fclose(f);

    if (rc == 0)
    {
        strcpy(name, path);
        src->name = name;
    }
    else
    {
        free(name);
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
