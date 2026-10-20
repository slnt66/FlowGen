#ifndef MODEL_H
#define MODEL_H

/*
 * Дерево блок-схемы в памяти: узлы, последовательности, функции, программа.
 *
 * Владение памятью:
 *   Node     владеет своими строками и вложенными списками;
 *   NodeList владеет узлами, добавленными через node_list_append;
 *   Function владеет своими строками и телом body;
 *   Program  владеет source_name и функциями, добавленными через program_add_function.
 * Конструкторы копируют переданные строки.
 * При нехватке памяти конструкторы возвращают NULL, функции с результатом int — -1.
 */

#include <stddef.h>

typedef enum
{
    NODE_PROCESS,
    NODE_DECL,      // процесс-объявление: можно скрыть при отрисовке
    NODE_CALL,      // предопределённый процесс
    NODE_IO,
    NODE_IF,
    NODE_WHILE,
    NODE_FOR
} NodeKind;

typedef struct Node Node;

// Последовательность узлов: тело функции, ветка if, тело цикла.
typedef struct
{
    Node  *head;
    Node  *tail;    // для добавления в конец за постоянное время
    size_t count;
} NodeList;

struct Node
{
    NodeKind kind;
    int      line;
    Node    *next;  // следующий узел в той же последовательности

    // Действителен только вариант, соответствующий kind.
    union
    {
        struct { char *text; }                                    simple;     // PROCESS, DECL, CALL, IO
        struct { char *cond; NodeList then_branch, else_branch; } if_node;
        struct { char *cond; NodeList body; }                     while_node;
        struct { char *init, *cond, *step; NodeList body; }       for_node;
    } as;
};

// kind для node_new_simple — только NODE_PROCESS..NODE_IO.
// Пустая часть заголовка for передаётся как "" (не NULL).
Node *node_new_simple(NodeKind kind, int line, const char *text);
Node *node_new_if   (int line, const char *cond);
Node *node_new_while(int line, const char *cond);
Node *node_new_for  (int line, const char *init, const char *cond, const char *step);

void node_list_init  (NodeList *list);
void node_list_append(NodeList *list, Node *node);  // список становится владельцем узла
void node_list_free  (NodeList *list);              // список снова пуст
void node_free       (Node *node);                  // с поддеревом; next не трогает; NULL допустим

typedef enum { FUNC_OK, FUNC_ERROR } FuncStatus;

typedef struct Function
{
    char      *name;
    char      *signature;
    int        line;
    FuncStatus status;
    char      *return_expr;    // NULL, если return нет
    NodeList   body;           // пуст при FUNC_ERROR
    int        error_line;     // только при FUNC_ERROR
    char      *error_message;  // только при FUNC_ERROR
    struct Function *next;
} Function;

typedef struct
{
    char     *source_name;
    Function *head, *tail;
    size_t    count;
} Program;

Function *function_new(const char *name, const char *signature, int line);
int  function_set_return(Function *f, const char *expr);
int  function_set_error (Function *f, int line, const char *message);  // освобождает body
void function_free(Function *f);                                       // NULL допустим

Program *program_new(const char *source_name);
void program_add_function(Program *p, Function *f);  // программа становится владельцем
void program_free(Program *p);                       // всё дерево; NULL допустим

#endif
