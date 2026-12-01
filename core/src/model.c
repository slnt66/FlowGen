/* создание и освобождение дерева блок-схемы */

#include "model.h"

#include <stdlib.h>
#include <string.h>

static char *copy_string(const char *s)
{
    char *copy = NULL;

    if (s != NULL)
    {
        size_t size = strlen(s) + 1;

        copy = malloc(size);
        if (copy != NULL) memcpy(copy, s, size);
    }
    return copy;
}

static Node *node_alloc(NodeKind kind, int line)
{
    Node *node = malloc(sizeof *node);

    if (node != NULL)
    {
        node->kind     = kind;
        node->line     = line;
        node->end_line = line;
        node->label    = NULL;
        node->next     = NULL;
    }
    return node;
}

// если строка не скопировалась, узел освобождается целиком
static Node *node_check_copied(Node *node, int copied)
{
    if (node != NULL && !copied)
    {
        node_free(node);
        node = NULL;
    }
    return node;
}

Node *node_new_simple(NodeKind kind, int line, const char *text)
{
    Node *node = node_alloc(kind, line);

    if (node != NULL) node->as.simple.text = copy_string(text);
    return node_check_copied(node, node != NULL && node->as.simple.text != NULL);
}

Node *node_new_if(int line, const char *cond)
{
    Node *node = node_alloc(NODE_IF, line);

    if (node != NULL)
    {
        node_list_init(&node->as.if_node.then_branch);
        node_list_init(&node->as.if_node.else_branch);
        node->as.if_node.cond = copy_string(cond);
    }
    return node_check_copied(node, node != NULL && node->as.if_node.cond != NULL);
}

Node *node_new_while(int line, const char *cond)
{
    Node *node = node_alloc(NODE_WHILE, line);

    if (node != NULL)
    {
        node_list_init(&node->as.while_node.body);
        node->as.while_node.cond = copy_string(cond);
    }
    return node_check_copied(node, node != NULL && node->as.while_node.cond != NULL);
}

Node *node_new_for(int line, const char *init, const char *cond, const char *step)
{
    Node *node = node_alloc(NODE_FOR, line);

    if (node != NULL)
    {
        node->as.for_node.range = (ForRange){ NULL, NULL, NULL, NULL };
        node_list_init(&node->as.for_node.body);
        node->as.for_node.init = copy_string(init);
        node->as.for_node.cond = copy_string(cond);
        node->as.for_node.step = copy_string(step);
    }
    return node_check_copied(node, node != NULL
                                   && node->as.for_node.init != NULL
                                   && node->as.for_node.cond != NULL
                                   && node->as.for_node.step != NULL);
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
    Node *node = list->head;

    while (node != NULL)
    {
        Node *next = node->next;   

        node_free(node);
        node = next;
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
                for_range_clear(&node->as.for_node.range);
                node_list_free(&node->as.for_node.body);
                break;
        }
        free(node->label);
        free(node);
    }
}

static int replace_string(char **field, const char *value)
{
    int   rc   = 0;
    char *copy = copy_string(value);

    if (value != NULL && copy == NULL)
        rc = -1;
    else
    {
        free(*field);
        *field = copy;
    }
    return rc;
}

int node_set_label(Node *node, const char *label)
{
    return replace_string(&node->label, label);
}

// копируются все четыре поля; если хоть одно не скопировалось, прежний range не меняется
int node_set_for_range(Node *node, const ForRange *range)
{
    int      rc   = 0;
    ForRange copy = { NULL, NULL, NULL, NULL };

    if (range != NULL)
    {
        copy.var  = copy_string(range->var);
        copy.from = copy_string(range->from);
        copy.to   = copy_string(range->to);
        copy.step = copy_string(range->step);

        if ((range->var  != NULL && copy.var  == NULL)
            || (range->from != NULL && copy.from == NULL)
            || (range->to   != NULL && copy.to   == NULL)
            || (range->step != NULL && copy.step == NULL))
            rc = -1;
    }

    if (rc == 0)
    {
        for_range_clear(&node->as.for_node.range);
        node->as.for_node.range = copy;
    }
    else
        for_range_clear(&copy);
    return rc;
}

void for_range_clear(ForRange *range)
{
    if (range != NULL)
    {
        free(range->var);
        free(range->from);
        free(range->to);
        free(range->step);
        *range = (ForRange){ NULL, NULL, NULL, NULL };
    }
}

Function *function_new(const char *name, const char *signature, int line)
{
    Function *f = malloc(sizeof *f);

    if (f != NULL)
    {
        f->name          = copy_string(name);
        f->signature     = copy_string(signature);
        f->start_label   = NULL;
        f->line          = line;
        f->status        = FUNC_OK;
        f->return_expr   = NULL;
        f->return_label  = NULL;
        f->return_line   = 0;
        f->end_line      = 0;
        f->error_line    = 0;
        f->error_message = NULL;
        f->next          = NULL;
        node_list_init(&f->body);

        if (f->name == NULL || f->signature == NULL)
        {
            function_free(f);
            f = NULL;
        }
    }
    return f;
}

int function_set_start_label(Function *f, const char *label)
{
    return replace_string(&f->start_label, label);
}

int function_set_return(Function *f, const char *expr)
{
    return replace_string(&f->return_expr, expr);
}

int function_set_return_label(Function *f, const char *label)
{
    return replace_string(&f->return_label, label);
}

int function_set_error(Function *f, int line, const char *message)
{
    int   rc   = 0;
    char *copy = copy_string(message);

    if (copy == NULL)
        rc = -1;
    else
    {
        node_list_free(&f->body);
        free(f->return_expr);
        free(f->return_label);
        free(f->error_message);

        f->return_expr   = NULL;
        f->return_label  = NULL;
        f->return_line   = 0;
        f->end_line      = 0;
        f->error_message = copy;
        f->error_line    = line;
        f->status        = FUNC_ERROR;
    }
    return rc;
}

void function_free(Function *f)
{
    if (f != NULL)
    {
        free(f->name);
        free(f->signature);
        free(f->start_label);
        free(f->return_expr);
        free(f->return_label);
        free(f->error_message);
        node_list_free(&f->body);
        free(f);
    }
}

Program *program_new(const char *source_name)
{
    Program *p = malloc(sizeof *p);

    if (p != NULL)
    {
        p->source_name = copy_string(source_name);
        p->head        = NULL;
        p->tail        = NULL;
        p->count       = 0;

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
