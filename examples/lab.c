/* Простая «лабораторная»: проверяет while, if/else, else if,
 * тела без скобок, пропуск директив, прототипов и глобальных объявлений. */
#include <stdio.h>
#define N 10

typedef int myint;
int counter = 0;
int table[3] = {1, 2, 3};
int is_prime(int n);

void print_primes(int limit)
{
    int n = 2;
    while (n <= limit) {
        if (is_prime(n))
            printf("%d ", n);   // тело без скобок
        n++;
    }
    putchar('\n');
}

int is_prime(int n)
{
    int result = 1;
    int d = 2;
    if (n < 2)
        result = 0;
    else
        while (d * d <= n && result) {
            if (n % d == 0)
                result = 0;
            d++;
        }
    return result;
}

int grade(int score)
{
    int g;
    if (score >= 90) {
        g = 5;
    } else if (score >= 75) {
        g = 4;
    } else if (score >= 60) {
        g = 3;
    } else {
        g = 2;
    }
    return g;
}

int max3(int a, int b, int c)
{
    myint m = a;            /* предупреждение: тип из typedef */
    m = m > b ? m : b;      /* предупреждение: тернарный оператор */
    if (c > m) { m = c; }
    return m;
}

int first_negative(int *arr, int len)
{
    int i;
    for (i = 0; i < len; i++) {
        if (arr[i] < 0)
            return i;       /* ошибка: return не в конце функции */
    }
    return -1;
}

int main(void)
{
    int limit;
    scanf("%d", &limit);
    print_primes(limit);
    int g = grade(limit);
    printf("%d %d\n", g, max3(1, 2, 3));
    return 0;
}
