/*
 * Прототип: заглушка classifier.h — любой оператор считается процессом.
 */

#include "classifier.h"

NodeKind classify_statement(const Token *first, const Token *last)
{
    (void)first; (void)last;
    return NODE_PROCESS;
}

bool classifier_unknown_type(const Token *first, const Token *last)
{
    (void)first; (void)last;
    return false;
}

bool classifier_has_ternary(const Token *first, const Token *last)
{
    (void)first; (void)last;
    return false;
}
