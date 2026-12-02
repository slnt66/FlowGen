/* Ветвления, циклы, тела без скобок и предупреждения. */
#include <stdio.h>

#define LIMIT 100

int collatz_steps(int n);

int collatz_steps(int n)
{
    int steps = 0;

    while (n != 1)
    {
        if (n % 2 == 0)
            n = n / 2;
        else
            n = 3 * n + 1;
        steps++;
    }
    return steps;
}

void classify(int x)
{
    if (x < 0) puts("отрицательное");
    else if (x == 0) puts("ноль");
    else
    {
        int big = x > LIMIT ? 1 : 0;
        printf("положительное, большое: %d\n", big);
    }
}

double average(const int *a, size_t n)
{
    double sum = 0;
    size_t i;

    for (i = 0; i < n; i++) sum += a[i];
    mysize_t count = n;
    return n > 0 ? sum / n : 0;
}

void read_all(void)
{
    int c = getchar();

    while (c != EOF)
    {
        putchar(c);
        c = getchar();
        if (c == '\n') break;
    }
}
