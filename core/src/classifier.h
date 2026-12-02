#ifndef CLASSIFIER_H
#define CLASSIFIER_H

/*
    определение вида ПРОСТОГО оператора: процесс, объявление, вызов, ввод/вывод
*/

#include <stdbool.h>
#include "lexer.h"
#include "model.h"

// NODE_PROCESS, NODE_DECL, NODE_CALL, NODE_IO
NodeKind classify_statement(const Token *first, const Token *last);

//для классификации функций работы с памятью
typedef enum { MEMORY_NONE, MEMORY_SKIP, MEMORY_INITIALIZER } MemoryStatement;
MemoryStatement classifier_memory_statement(const Token *first, const Token *last);

bool classifier_unknown_type(const Token *first, const Token *last);  
bool classifier_has_ternary (const Token *first, const Token *last);

#endif
