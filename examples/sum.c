int sum(int n) {
    int s = 0;
    for (int i = 1; i <= n; i++) {
        if (i % 2 == 0) {
            s += i;
        }
    }
    printf("%d\n", s);
    return s;
}

int find(int x) {
    do { x--; } while (x > 0);
    return x;
}
