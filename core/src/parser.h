#ifndef PARSER_H
#define PARSER_H

#include "diagnostics.h"
#include "lexer.h"
#include "model.h"

#define MAX_NESTING 64 //глубина рекурсии

// Добавляет найденные функции в переданную program
// После FUNC_ERROR разбор продолжается со следующей функции
// Передай NULL в warnings, чтобы пропустить предупреждения
// Возвращает 0 по завершении или -1 при нехватке памяти
// При -1 ошибка записана в err, а program может быть заполнена частично
int parse_program(const TokenArray *tokens, Program *program,
                  WarningList *warnings, Diagnostic *err);

#endif
