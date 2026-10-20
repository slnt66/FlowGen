#ifndef CLASSIFIER_H
#define CLASSIFIER_H

/*
 * classifier — определение вида простого оператора (процесс, объявление,
 * вызов, ввод/вывод). Содержит списки имён типов и функций ввода/вывода.
 * Не печатает и не выделяет память; результат зависит только от токенов.
 *
 * first..last — токены одного простого оператора включительно,
 * тот же диапазон, что передаётся в token_range_text (обычно last — ';').
 */

#include <stdbool.h>
#include "lexer.h"
#include "model.h"

/* Основная функция: вид блока — NODE_PROCESS, NODE_DECL, NODE_CALL или NODE_IO.
 * Любой простой оператор получает вид; ошибок нет. */
NodeKind classify_statement(const Token *first, const Token *last);

/* ---- Проверки для предупреждений. Вызываются только кодом предупреждений;
 *      при удалении предупреждений удаляются вместе с ним, classify_statement не меняется. ---- */

/* true — оператор начинается с двух имён подряд, первое не является известным типом
 * (вероятно, объявление с типом из typedef: такие типы не распознаются). */
bool classifier_unknown_type(const Token *first, const Token *last);

/* true — в операторе есть тернарный оператор (токен '?'). */
bool classifier_has_ternary(const Token *first, const Token *last);

#endif /* CLASSIFIER_H */
