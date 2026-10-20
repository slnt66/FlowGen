/*
 * Прототип: заглушка model.h — функции пока ничего не делают.
 * (void)x подавляет предупреждение о неиспользуемом параметре.
 */

#include "model.h"

Node *node_new_simple(NodeKind kind, int line, const char *text)
{
    (void)kind; (void)line; (void)text;
    return NULL;
}

Node *node_new_if(int line, const char *cond)
{
    (void)line; (void)cond;
    return NULL;
}

Node *node_new_while(int line, const char *cond)
{
    (void)line; (void)cond;
    return NULL;
}

Node *node_new_for(int line, const char *init, const char *cond, const char *step)
{
    (void)line; (void)init; (void)cond; (void)step;
    return NULL;
}

void node_list_init(NodeList *list)
{
    list->head  = NULL;
    list->tail  = NULL;
    list->count = 0;
}

void node_list_append(NodeList *list, Node *node)
{
    (void)list; (void)node;
}

void node_list_free(NodeList *list)
{
    node_list_init(list);
}

void node_free(Node *node)
{
    (void)node;
}

Function *function_new(const char *name, const char *signature, int line)
{
    (void)name; (void)signature; (void)line;
    return NULL;
}

int function_set_return(Function *f, const char *expr)
{
    (void)f; (void)expr;
    return -1;
}

int function_set_error(Function *f, int line, const char *message)
{
    (void)f; (void)line; (void)message;
    return -1;
}

void function_free(Function *f)
{
    (void)f;
}

Program *program_new(const char *source_name)
{
    (void)source_name;
    return NULL;
}

void program_add_function(Program *p, Function *f)
{
    (void)p; (void)f;
}

void program_free(Program *p)
{
    (void)p;
}
