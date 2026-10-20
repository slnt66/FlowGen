#ifndef PARSER_H
#define PARSER_H

/*
 * Построение дерева из токенов рекурсивным спуском.
 * Ошибки функций записываются в модель, предупреждения — в WarningList.
 */

#include "diagnostics.h"
#include "lexer.h"
#include "model.h"

#define MAX_NESTING 64

// Добавляет функции с телом в program, созданную вызывающим.
// Ошибка внутри функции не прерывает разбор: функция получает FUNC_ERROR.
// warnings может быть NULL.
// 0 — разбор завершён; -1 — нехватка памяти, причина в err
// (program может содержать часть функций и освобождается как обычно).
int parse_program(const TokenArray *tokens, Program *program,
                  WarningList *warnings, Diagnostic *err);

#endif
