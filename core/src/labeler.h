#ifndef LABELER_H
#define LABELER_H

#include "lexer.h"
#include "model.h"

// Простой оператор без завершающего ';'
// kind задаёт классификатор
// 0 при успехе и -1 при нехватке памяти
// Если подписи нет, в *out будет NULL
// Готовую строку освобождает вызывающий
int label_statement (const Token *begin, const Token *end, NodeKind kind, char **out);

// Объявление с выделением памяти
int label_memory_initializer(const Token *begin, const Token *end, char **out);

// name указывает на токен перед '('
int label_function_start(const Token *name, const Token *begin, const Token *end, char **out);

// Условие if или while и выражение return
int label_expression(const Token *begin, const Token *end, char **out);

// Три части for лежат в одном массиве токенов
// Полный заголовок от init_begin до step_end включает оба разделителя
// Для канонического цикла заполняется *out
// В остальных случаях *out_label получает подпись при наличии NULL в заголовке
// Неиспользуемые указатели равны NULL
// Для освобождения результатов служат for_range_clear и free
int label_for(const Token *init_begin, const Token *init_end,
              const Token *cond_begin, const Token *cond_end,
              const Token *step_begin, const Token *step_end,
              ForRange *out, char **out_label);

#endif
