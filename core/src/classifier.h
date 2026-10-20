#ifndef CLASSIFIER_H
#define CLASSIFIER_H

/*
 * Определение вида простого оператора: процесс, объявление, вызов, ввод/вывод.
 * first..last — токены одного оператора включительно, обычно last — ';'.
 */

#include <stdbool.h>
#include "lexer.h"
#include "model.h"

// Возвращает NODE_PROCESS, NODE_DECL, NODE_CALL или NODE_IO; ошибок нет.
NodeKind classify_statement(const Token *first, const Token *last);

// Проверки только для предупреждений: удаляются вместе с ними,
// classify_statement от них не зависит.
bool classifier_unknown_type(const Token *first, const Token *last);  // два имени подряд, первое не тип
bool classifier_has_ternary (const Token *first, const Token *last);

#endif
