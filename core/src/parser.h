#ifndef PARSER_H
#define PARSER_H

/*
 * parser — построение дерева из токенов методом рекурсивного спуска.
 * Вызывает classifier для простых операторов.
 * Не печатает: ошибки функций записываются в модель, предупреждения — в WarningList.
 */

#include "diagnostics.h"
#include "lexer.h"
#include "model.h"

#define MAX_NESTING 64   /* предельная глубина вложенности управляющих конструкций */

/* Разбирает весь массив токенов (завершённый TOK_EOF) и добавляет найденные
 * функции с телом в program (создаётся вызывающим через program_new).
 * Ошибка внутри функции не прерывает разбор: функция получает FUNC_ERROR.
 * warnings может быть NULL (предупреждения отключены).
 *
 * 0  — разбор завершён (в program могут быть функции с FUNC_ERROR);
 * -1 — ошибка уровня файла (нехватка памяти), причина в err;
 *      program может содержать часть функций и освобождается вызывающим как обычно. */
int parse_program(const TokenArray *tokens, Program *program,
                  WarningList *warnings, Diagnostic *err);

#endif /* PARSER_H */
