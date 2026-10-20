/*
 * Прототип: создание и освобождение дерева блок-схемы.
 */

#include "model.h"

#include <stdlib.h>
#include <string.h>

// strdup нет в стандарте C11
static char *dup_str(const char *s)
{
    char *copy = NULL;

    if (s != NULL)
    {
        size_t n = strlen(s) + 1;
        copy = malloc(n);
        if (copy != NULL) memcpy(copy, s, n);
    }
    return copy;
}

static Node *node_alloc(NodeKind kind, int line)
{
    Node *n = calloc(1, sizeof *n);   // calloc: все указатели и списки сразу пусты

    if (n != NULL)
    {
        n->kind = kind;
        n->line = line;
    }
    return n;
}

Node *node_new_simple(NodeKind kind, int line, const char *text)
{
    Node *n = node_alloc(kind, line);

    if (n != NULL)
    {
        n->as.simple.text = dup_str(text);
        if (n->as.simple.text == NULL)
        {
            free(n);
            n = NULL;
        }
    }
    return n;
}

Node *node_new_if(int line, const char *cond)
{
    Node *n = node_alloc(NODE_IF, line);

    if (n != NULL)
    {
        n->as.if_node.cond = dup_str(cond);
        if (n->as.if_node.cond == NULL)
        {
            free(n);
            n = NULL;
        }
    }
    return n;
}

Node *node_new_while(int line, const char *cond)
{
    Node *n = node_alloc(NODE_WHILE, line);

    if (n != NULL)
    {
        n->as.while_node.cond = dup_str(cond);
        if (n->as.while_node.cond == NULL)
        {
            free(n);
            n = NULL;
        }
    }
    return n;
}

Node *node_new_for(int line, const char *init, const char *cond, const char *step)
{
    Node *n = node_alloc(NODE_FOR, line);

    if (n != NULL)
    {
        n->as.for_node.init = dup_str(init);
        n->as.for_node.cond = dup_str(cond);
        n->as.for_node.step = dup_str(step);

        if (n->as.for_node.init == NULL || n->as.for_node.cond == NULL
            || n->as.for_node.step == NULL)
        {
            node_free(n);   // освободит и те строки, что успели скопироваться
            n = NULL;
        }
    }
    return n;
}

void node_list_init(NodeList *list)
{
    list->head  = NULL;
    list->tail  = NULL;
    list->count = 0;
}

void node_list_append(NodeList *list, Node *node)
{
    node->next = NULL;

    if (list->tail == NULL)
        list->head = node;
    else
        list->tail->next = node;

    list->tail = node;
    list->count++;
}

void node_list_free(NodeList *list)
{
    Node *n = list->head;

    while (n != NULL)
    {
        Node *next = n->next;
        node_free(n);
        n = next;
    }
    node_list_init(list);
}

void node_free(Node *node)
{
    if (node != NULL)
    {
        switch (node->kind)
        {
            case NODE_PROCESS:
            case NODE_DECL:
            case NODE_CALL:
            case NODE_IO:
                free(node->as.simple.text);
                break;

            case NODE_IF:
                free(node->as.if_node.cond);
                node_list_free(&node->as.if_node.then_branch);
                node_list_free(&node->as.if_node.else_branch);
                break;

            case NODE_WHILE:
                free(node->as.while_node.cond);
                node_list_free(&node->as.while_node.body);
                break;

            case NODE_FOR:
                free(node->as.for_node.init);
                free(node->as.for_node.cond);
                free(node->as.for_node.step);
                node_list_free(&node->as.for_node.body);
                break;
        }
        free(node);
    }
}

Function *function_new(const char *name, const char *signature, int line)
{
    Function *f = calloc(1, sizeof *f);

    if (f != NULL)
    {
        f->name      = dup_str(name);
        f->signature = dup_str(signature);
        f->line      = line;
        f->status    = FUNC_OK;

        if (f->name == NULL || f->signature == NULL)
        {
            function_free(f);
            f = NULL;
        }
    }
    return f;
}

int function_set_return(Function *f, const char *expr)
{
    int   rc   = 0;
    char *copy = dup_str(expr);

    if (expr != NULL && copy == NULL)
    {
        rc = -1;
    }
    else
    {
        free(f->return_expr);
        f->return_expr = copy;
    }
    return rc;
}

int function_set_error(Function *f, int line, const char *message)
{
    node_list_free(&f->body);
    free(f->return_expr);
    free(f->error_message);

    f->return_expr   = NULL;
    f->error_message = dup_str(message);
    f->error_line    = line;
    f->status        = FUNC_ERROR;

    return f->error_message != NULL ? 0 : -1;
}

void function_free(Function *f)
{
    if (f != NULL)
    {
        free(f->name);
        free(f->signature);
        free(f->return_expr);
        free(f->error_message);
        node_list_free(&f->body);
        free(f);
    }
}

Program *program_new(const char *source_name)
{
    Program *p = calloc(1, sizeof *p);

    if (p != NULL)
    {
        p->source_name = dup_str(source_name);
        if (p->source_name == NULL)
        {
            free(p);
            p = NULL;
        }
    }
    return p;
}

void program_add_function(Program *p, Function *f)
{
    f->next = NULL;

    if (p->tail == NULL)
        p->head = f;
    else
        p->tail->next = f;

    p->tail = f;
    p->count++;
}

void program_free(Program *p)
{
    if (p != NULL)
    {
        Function *f = p->head;
        while (f != NULL)
        {
            Function *next = f->next;
            function_free(f);
            f = next;
        }
        free(p->source_name);
        free(p);
    }
}
