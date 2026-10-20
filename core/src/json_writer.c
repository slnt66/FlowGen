/*
 * Прототип: заглушка json_writer.h — запись пока не выполняется.
 */

#include "json_writer.h"

int json_write_program(FILE *out, const Program *program)
{
    (void)out; (void)program;
    return -1;
}

int json_write_string(FILE *out, const char *s)
{
    (void)out; (void)s;
    return -1;
}
