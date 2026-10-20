/*
 * Прототип: заглушка parser.h — разбор пока не выполняется.
 */

#include "parser.h"

#include "classifier.h"

int parse_program(const TokenArray *tokens, Program *program,
                  WarningList *warnings, Diagnostic *err)
{
    (void)tokens; (void)program; (void)warnings;

    diag_set(err, 0, "модуль parser ещё не реализован в прототипе");
    return -1;
}
