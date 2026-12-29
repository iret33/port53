// Test helper: exposes the app's socket engine to the Node tests on Linux and
// macOS. Not part of the app.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "../../modules/port53/ios/p53net.h"

static uint8_t buffer[1 << 20];

static int from_hex(const char *text, uint8_t *out) {
  int n = (int)strlen(text) / 2;
  for (int i = 0; i < n; i++) {
    unsigned int v;
    sscanf(text + 2 * i, "%2x", &v);
    out[i] = (uint8_t)v;
  }
  return n;
}
static void to_hex(const uint8_t *data, int n) {
  for (int i = 0; i < n; i++) printf("%02x", data[i]);
  printf("\n");
}

int main(int argc, char **argv) {
  static char text[1 << 18];
  static uint8_t in[1 << 18];
  double ms[1024], rtt = -1;
  int state[1024];
  if (argc < 2) return 2;
  const char *cmd = argv[1];
#define A(i) (argc > (i) ? argv[i] : "")
#define N(i) atoi(A(i))
  if (!strcmp(cmd, "tcp") || !strcmp(cmd, "ping")) {
    int count = N(3), r;
    size_t n = fread(text, 1, sizeof text - 1, stdin);
    text[n] = 0;
    if (*cmd == 't')
      r = p53_tcp(text, count, N(2), N(4), ms, state);
    else
      r = p53_ping(text, count, N(2), N(4), ms);
    printf("%d\n", r);
    for (int i = 0; i < r; i++)
      printf("%d %.3f\n", *cmd == 't' ? state[i] : 0, ms[i]);
  } else if (!strcmp(cmd, "udp")) {
    int r = p53_udp(A(2), N(3), in, from_hex(A(4), in), N(5), buffer,
                    sizeof buffer, &rtt);
    printf("%d %.3f\n", r, rtt);
    if (r > 0) to_hex(buffer, r);
  } else if (!strcmp(cmd, "talk")) {
    int r = p53_talk(A(2), N(3), in, from_hex(A(4), in), N(5), buffer,
                     N(6) > 0 ? N(6) : 65536);
    printf("%d 0\n", r);
    if (r > 0) to_hex(buffer, r);
  } else if (!strcmp(cmd, "hop")) {
    int r = p53_hop(A(2), N(3), N(4), N(5), text, sizeof text, &rtt);
    printf("%d %.3f\n%s\n", r, rtt, text);
  } else if (!strcmp(cmd, "interfaces")) {
    p53_interfaces(text, sizeof text);
    fputs(text, stdout);
  } else if (!strcmp(cmd, "neighbours")) {
    int n = from_hex(A(2), in);
    p53_parse_neighbours(in, (size_t)n, text, sizeof text);
    fputs(text, stdout);
  } else {
    return 2;
  }
  return 0;
}
