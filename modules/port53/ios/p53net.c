#ifdef __APPLE__
#define __APPLE_USE_RFC_3542 1
#else
#define _GNU_SOURCE 1
#endif

#include "p53net.h"

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netdb.h>
#include <netinet/in.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#ifdef __APPLE__
#include <sys/sysctl.h>
#endif

#define P53_LIMIT 1024
#define P53_WIDTH 128

typedef struct {
  struct sockaddr_storage address;
  socklen_t length;
} endpoint;

static double now_ms(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (double)t.tv_sec * 1000.0 + (double)t.tv_nsec / 1e6;
}

static int remaining(double deadline) {
  double left = deadline - now_ms();
  if (left <= 0) return 0;
  return (int)(left + 0.999);
}

static int parse_endpoint(const char *text, int port, endpoint *out) {
  struct addrinfo hints, *found = NULL;
  char service[8];
  // Numeric only: this call must never start a DNS lookup of its own.
  char scratch[16];
  char bare[80];
  snprintf(bare, sizeof bare, "%s", text);
  char *zone = strchr(bare, '%');
  if (zone) *zone = 0;
  if (inet_pton(AF_INET, bare, scratch) != 1 &&
      inet_pton(AF_INET6, bare, scratch) != 1)
    return -EINVAL;
  memset(&hints, 0, sizeof hints);
  hints.ai_family = AF_UNSPEC;
  hints.ai_socktype = SOCK_DGRAM;
#ifdef __APPLE__
  // On IPv6-only cellular networks this maps an IPv4 literal through NAT64.
  hints.ai_flags = AI_DEFAULT;
#else
  hints.ai_flags = AI_NUMERICHOST;
#endif
  snprintf(service, sizeof service, "%d", port);
  if (getaddrinfo(text, service, &hints, &found) != 0 || !found) return -EINVAL;
  memcpy(&out->address, found->ai_addr, found->ai_addrlen);
  out->length = found->ai_addrlen;
  freeaddrinfo(found);
  return 0;
}

// Reads line `index` pairs in order. Advances *cursor past the line.
static int next_target(const char **cursor, endpoint *out) {
  const char *start = *cursor;
  const char *end = strchr(start, '\n');
  size_t size = end ? (size_t)(end - start) : strlen(start);
  char line[96];
  int port = 0;
  *cursor = end ? end + 1 : start + size;
  if (size == 0 || size >= sizeof line) return -EINVAL;
  memcpy(line, start, size);
  line[size] = 0;
  char *space = strchr(line, ' ');
  if (space) {
    *space = 0;
    port = atoi(space + 1);
    if (port < 1 || port > 65535) return -EINVAL;
  }
  return parse_endpoint(line, port, out);
}

static int open_socket(int family, int type, int protocol) {
  int fd = socket(family, type, protocol);
  if (fd < 0) return -errno;
  int flags = fcntl(fd, F_GETFL, 0);
  fcntl(fd, F_SETFL, flags | O_NONBLOCK);
  fcntl(fd, F_SETFD, FD_CLOEXEC);
#ifdef SO_NOSIGPIPE
  int on = 1;
  setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, sizeof on);
#endif
  return fd;
}

static int wait_for(int fd, short events, double deadline) {
  for (;;) {
    struct pollfd p = {.fd = fd, .events = events, .revents = 0};
    int n = poll(&p, 1, remaining(deadline));
    if (n > 0) return 1;
    if (n == 0) return 0;
    if (errno != EINTR) return -errno;
  }
}

static int classify(int error) {
  switch (error) {
    case 0:
      return P53_OPEN;
    case ECONNREFUSED:
    case ECONNRESET:
      return P53_REFUSED;
    case ETIMEDOUT:
      return P53_SILENT;
    default:
      return P53_UNREACHABLE;
  }
}

int p53_tcp(const char *targets, int count, int timeout_ms, int width,
            double *ms, int *state) {
  if (!targets || count < 0 || count > P53_LIMIT) return -EINVAL;
  if (width < 1) width = 1;
  if (width > P53_WIDTH) width = P53_WIDTH;
  struct pollfd polls[P53_WIDTH];
  int which[P53_WIDTH];
  double began[P53_WIDTH];
  int active = 0, next = 0, done = 0;
  const char *cursor = targets;

  while (done < count) {
    while (active < width && next < count) {
      int index = next++;
      endpoint to;
      ms[index] = -1;
      state[index] = P53_UNREACHABLE;
      if (next_target(&cursor, &to) != 0) {
        done++;
        continue;
      }
      int fd = open_socket(to.address.ss_family, SOCK_STREAM, 0);
      // Out of descriptors: other scans will release theirs in a moment.
      for (int tries = 0; (fd == -EMFILE || fd == -ENFILE) && tries < 50;
           tries++) {
        usleep(20000);
        fd = open_socket(to.address.ss_family, SOCK_STREAM, 0);
      }
      if (fd < 0) {
        done++;
        continue;
      }
      double start = now_ms();
      int error =
          connect(fd, (struct sockaddr *)&to.address, to.length) ? errno : 0;
      if (error != EINPROGRESS) {
        state[index] = classify(error);
        if (state[index] == P53_OPEN || state[index] == P53_REFUSED)
          ms[index] = now_ms() - start;
        close(fd);
        done++;
        continue;
      }
      polls[active].fd = fd;
      polls[active].events = POLLOUT;
      polls[active].revents = 0;
      which[active] = index;
      began[active] = start;
      active++;
    }
    if (!active) continue;

    double soonest = began[0];
    for (int i = 1; i < active; i++)
      if (began[i] < soonest) soonest = began[i];
    int n = poll(polls, (nfds_t)active, remaining(soonest + timeout_ms));
    if (n < 0 && errno != EINTR) {
      int error = errno;
      for (int i = 0; i < active; i++) close(polls[i].fd);
      return -error;
    }
    double at = now_ms();
    for (int i = 0; i < active;) {
      int index = which[i];
      int finished = 0;
      if (n > 0 && polls[i].revents) {
        int error = 0;
        socklen_t size = sizeof error;
        if (getsockopt(polls[i].fd, SOL_SOCKET, SO_ERROR, &error, &size) != 0)
          error = errno;
        state[index] = classify(error);
        if (state[index] == P53_OPEN || state[index] == P53_REFUSED)
          ms[index] = at - began[i];
        finished = 1;
      } else if (at - began[i] >= timeout_ms) {
        state[index] = P53_SILENT;
        finished = 1;
      }
      if (finished) {
        close(polls[i].fd);
        active--;
        polls[i] = polls[active];
        which[i] = which[active];
        began[i] = began[active];
        done++;
      } else {
        i++;
      }
    }
  }
  return count;
}

static uint16_t checksum(const uint8_t *data, size_t size) {
  uint32_t sum = 0;
  for (size_t i = 0; i + 1 < size; i += 2)
    sum += (uint32_t)((data[i] << 8) | data[i + 1]);
  if (size & 1) sum += (uint32_t)(data[size - 1] << 8);
  while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16);
  return (uint16_t)~sum;
}

// The kernel may rewrite the ICMP identifier, so replies are matched on
// sequence plus this marker, which also carries the target's index.
#define ECHO_SIZE 40
static const uint8_t marker[8] = {'p', 'o', 'r', 't', '5', '3', 'v', '3'};

static void build_echo(uint8_t *packet, int v6, uint16_t sequence,
                       uint32_t index, uint32_t nonce) {
  memset(packet, 0, ECHO_SIZE);
  packet[0] = v6 ? 128 : 8;
  packet[4] = 0x53;
  packet[5] = 0x53;
  packet[6] = (uint8_t)(sequence >> 8);
  packet[7] = (uint8_t)sequence;
  memcpy(packet + 8, marker, 8);
  memcpy(packet + 16, &index, 4);
  memcpy(packet + 20, &nonce, 4);
  if (!v6) {
    uint16_t sum = checksum(packet, ECHO_SIZE);
    packet[2] = (uint8_t)(sum >> 8);
    packet[3] = (uint8_t)sum;
  }
}

// Darwin hands over the IPv4 header with the message, Linux does not.
static const uint8_t *skip_header(const uint8_t *data, int *size) {
  if (*size >= 20 && (data[0] >> 4) == 4) {
    int header = (data[0] & 15) * 4;
    if (header >= 20 && header <= *size) {
      *size -= header;
      return data + header;
    }
  }
  return data;
}

static int same_host(const struct sockaddr_storage *a,
                     const struct sockaddr_storage *b) {
  if (a->ss_family != b->ss_family) return 0;
  if (a->ss_family == AF_INET)
    return ((const struct sockaddr_in *)a)->sin_addr.s_addr ==
           ((const struct sockaddr_in *)b)->sin_addr.s_addr;
  return memcmp(&((const struct sockaddr_in6 *)a)->sin6_addr,
                &((const struct sockaddr_in6 *)b)->sin6_addr, 16) == 0;
}

int p53_ping(const char *targets, int count, int timeout_ms, int sequence,
             double *ms) {
  if (!targets || count < 1 || count > P53_LIMIT) return -EINVAL;
  endpoint *to = calloc((size_t)count, sizeof *to);
  double *sent = calloc((size_t)count, sizeof *sent);
  if (!to || !sent) {
    free(to);
    free(sent);
    return -ENOMEM;
  }
  int fd4 = -1, fd6 = -1, result = count, waiting = 0;
  uint32_t nonce = (uint32_t)(now_ms() * 1000) ^ (uint32_t)getpid();
  const char *cursor = targets;
  double deadline = now_ms() + timeout_ms;

  for (int i = 0; i < count; i++) {
    ms[i] = -2;
    if (next_target(&cursor, &to[i]) != 0) continue;
    int v6 = to[i].address.ss_family == AF_INET6;
    int *fd = v6 ? &fd6 : &fd4;
    if (*fd == -1) {
      *fd = open_socket(v6 ? AF_INET6 : AF_INET, SOCK_DGRAM,
                        v6 ? IPPROTO_ICMPV6 : IPPROTO_ICMP);
      if (*fd < 0) {
        result = *fd;
        *fd = -1;
        break;
      }
      int room = 256 * 1024;
      setsockopt(*fd, SOL_SOCKET, SO_RCVBUF, &room, sizeof room);
    }
    uint8_t packet[ECHO_SIZE];
    build_echo(packet, v6, (uint16_t)sequence, (uint32_t)i, nonce);
    sent[i] = now_ms();
    ssize_t n = sendto(*fd, packet, sizeof packet, 0,
                       (struct sockaddr *)&to[i].address, to[i].length);
    if (n < 0 && (errno == ENOBUFS || errno == EAGAIN)) {
      usleep(4000);
      sent[i] = now_ms();
      n = sendto(*fd, packet, sizeof packet, 0,
                 (struct sockaddr *)&to[i].address, to[i].length);
    }
    if (n == (ssize_t)sizeof packet) {
      ms[i] = -1;
      waiting++;
    }
    // A short pause every few packets keeps weak routers from dropping them.
    if (i % 16 == 15) usleep(2000);
  }
  if (result > 0) {
    if (count > 1) deadline = now_ms() + timeout_ms;
    while (waiting > 0) {
      struct pollfd p[2];
      int k = 0;
      if (fd4 >= 0) p[k++] = (struct pollfd){.fd = fd4, .events = POLLIN};
      if (fd6 >= 0) p[k++] = (struct pollfd){.fd = fd6, .events = POLLIN};
      int left = remaining(deadline);
      if (!left) break;
      int n = poll(p, (nfds_t)k, left);
      if (n < 0 && errno == EINTR) continue;
      if (n <= 0) break;
      for (int i = 0; i < k; i++) {
        if (!p[i].revents) continue;
        for (;;) {
          uint8_t data[1500];
          struct sockaddr_storage from;
          memset(&from, 0, sizeof from);
          socklen_t length = sizeof from;
          ssize_t got = recvfrom(p[i].fd, data, sizeof data, 0,
                                 (struct sockaddr *)&from, &length);
          double at = now_ms();
          if (got < 0) break;
          int size = (int)got;
          const uint8_t *m = skip_header(data, &size);
          if (size < 24 || (m[0] != 0 && m[0] != 129)) continue;
          uint32_t index, seen;
          memcpy(&index, m + 16, 4);
          memcpy(&seen, m + 20, 4);
          if (memcmp(m + 8, marker, 8) || seen != nonce ||
              index >= (uint32_t)count || ms[index] != -1 ||
              ((m[6] << 8) | m[7]) != (sequence & 0xffff) ||
              !same_host(&from, &to[index].address))
            continue;
          ms[index] = at - sent[index];
          waiting--;
        }
      }
    }
  }
  if (fd4 >= 0) close(fd4);
  if (fd6 >= 0) close(fd6);
  free(to);
  free(sent);
  return result;
}

int p53_udp(const char *address, int port, const uint8_t *request, int length,
            int timeout_ms, uint8_t *reply, int capacity, double *ms) {
  endpoint to;
  if (length < 0 || capacity < 1 || port < 1 || port > 65535) return -EINVAL;
  int error = parse_endpoint(address, port, &to);
  if (error) return error;
  int fd = open_socket(to.address.ss_family, SOCK_DGRAM, 0);
  if (fd < 0) return fd;
  int result;
  double start = now_ms(), deadline = start + timeout_ms;
  // Connected, so only this peer can answer and "port closed" is reported.
  if (connect(fd, (struct sockaddr *)&to.address, to.length) != 0 ||
      send(fd, request, (size_t)length, 0) != length) {
    result = -errno;
  } else {
    int ready = wait_for(fd, POLLIN, deadline);
    if (ready == 0) {
      result = -ETIMEDOUT;
    } else if (ready < 0) {
      result = ready;
    } else {
      ssize_t n = recv(fd, reply, (size_t)capacity, 0);
      result = n < 0 ? -errno : (int)n;
      if (ms) *ms = now_ms() - start;
    }
  }
  close(fd);
  return result;
}

int p53_talk(const char *address, int port, const uint8_t *request, int length,
             int timeout_ms, uint8_t *reply, int capacity) {
  endpoint to;
  if (length < 0 || capacity < 1 || port < 1 || port > 65535) return -EINVAL;
  int error = parse_endpoint(address, port, &to);
  if (error) return error;
  int fd = open_socket(to.address.ss_family, SOCK_STREAM, 0);
  if (fd < 0) return fd;
  double deadline = now_ms() + timeout_ms;
  int result = 0;
  if (connect(fd, (struct sockaddr *)&to.address, to.length) != 0 &&
      errno != EINPROGRESS)
    result = -errno;
  if (!result) {
    int ready = wait_for(fd, POLLOUT, deadline);
    if (ready <= 0) {
      result = ready ? ready : -ETIMEDOUT;
    } else {
      socklen_t size = sizeof error;
      if (getsockopt(fd, SOL_SOCKET, SO_ERROR, &error, &size) == 0 && error)
        result = -error;
    }
  }
#ifdef MSG_NOSIGNAL
  const int quiet = MSG_NOSIGNAL;
#else
  const int quiet = 0;
#endif
  int sent = 0;
  while (!result && sent < length) {
    ssize_t n = send(fd, request + sent, (size_t)(length - sent), quiet);
    if (n > 0) {
      sent += (int)n;
    } else if (n < 0 && (errno == EAGAIN || errno == EINTR)) {
      if (wait_for(fd, POLLOUT, deadline) <= 0) result = -ETIMEDOUT;
    } else {
      result = -errno;
    }
  }
  int got = 0;
  while (!result && got < capacity) {
    int ready = wait_for(fd, POLLIN, deadline);
    if (ready <= 0) break;  // Time is up: whatever arrived is the answer.
    ssize_t n = recv(fd, reply + got, (size_t)(capacity - got), 0);
    if (n == 0) break;
    if (n < 0) {
      if (errno == EAGAIN || errno == EINTR) continue;
      if (!got) result = -errno;
      break;
    }
    got += (int)n;
  }
  close(fd);
  return result ? result : got;
}

static void describe(const struct sockaddr_storage *from, char *out,
                     int capacity) {
  if (from->ss_family == AF_INET6)
    inet_ntop(AF_INET6, &((const struct sockaddr_in6 *)from)->sin6_addr, out,
              (socklen_t)capacity);
  else
    inet_ntop(AF_INET, &((const struct sockaddr_in *)from)->sin_addr, out,
              (socklen_t)capacity);
}

// Classic traceroute: a UDP packet to an unlikely port with a small hop limit,
// and an ICMP socket that hears "time exceeded" or "port unreachable".
int p53_hop(const char *address, int ttl, int probe, int timeout_ms,
            char *from, int capacity, double *ms) {
  endpoint to;
  int port = 33434 + (probe % 200);
  if (ttl < 1 || ttl > 64 || capacity < INET6_ADDRSTRLEN) return -EINVAL;
  from[0] = 0;
  int error = parse_endpoint(address, port, &to);
  if (error) return error;
  int v6 = to.address.ss_family == AF_INET6;
  int listen_type = SOCK_DGRAM;
#ifndef __APPLE__
  listen_type = SOCK_RAW;  // Linux test helper only; it runs as root.
#endif
  int ear = open_socket(v6 ? AF_INET6 : AF_INET, listen_type,
                        v6 ? IPPROTO_ICMPV6 : IPPROTO_ICMP);
  if (ear < 0) return ear;
  int fd = open_socket(v6 ? AF_INET6 : AF_INET, SOCK_DGRAM, IPPROTO_UDP);
  if (fd < 0) {
    close(ear);
    return fd;
  }
  int result = 0;
  if (v6)
    setsockopt(fd, IPPROTO_IPV6, IPV6_UNICAST_HOPS, &ttl, sizeof ttl);
  else
    setsockopt(fd, IPPROTO_IP, IP_TTL, &ttl, sizeof ttl);
  uint8_t payload[24];
  memset(payload, 0, sizeof payload);
  memcpy(payload, marker, sizeof marker);
  double start = now_ms(), deadline = start + timeout_ms;
  if (sendto(fd, payload, sizeof payload, 0, (struct sockaddr *)&to.address,
             to.length) < 0)
    result = -errno;
  while (!result) {
    int ready = wait_for(ear, POLLIN, deadline);
    if (ready <= 0) break;
    uint8_t data[1500];
    struct sockaddr_storage peer;
    memset(&peer, 0, sizeof peer);
    socklen_t length = sizeof peer;
    ssize_t got = recvfrom(ear, data, sizeof data, 0, (struct sockaddr *)&peer,
                           &length);
    if (got < 0) continue;
    double at = now_ms();
    int size = (int)got;
    const uint8_t *m = v6 ? data : skip_header(data, &size);
    int expired = v6 ? 3 : 11, refused = v6 ? 1 : 3;
    if (size < 8 + (v6 ? 40 : 20) + 8 || (m[0] != expired && m[0] != refused))
      continue;
    // The message quotes the packet that caused it. Check it is ours.
    const uint8_t *inner = m + 8;
    int skip = v6 ? 40 : (inner[0] & 15) * 4;
    if (8 + skip + 4 > size) continue;
    if (((inner[skip + 2] << 8) | inner[skip + 3]) != port) continue;
    if (v6 ? memcmp(inner + 24,
                    &((struct sockaddr_in6 *)&to.address)->sin6_addr, 16)
           : memcmp(inner + 16,
                    &((struct sockaddr_in *)&to.address)->sin_addr, 4))
      continue;
    describe(&peer, from, capacity);
    if (ms) *ms = at - start;
    result = same_host(&peer, &to.address) || m[0] == refused ? 2 : 1;
  }
  close(fd);
  close(ear);
  return result;
}

int p53_interfaces(char *out, int capacity) {
  struct ifaddrs *list = NULL;
  int used = 0;
  if (capacity < 1) return -EINVAL;
  out[0] = 0;
  if (getifaddrs(&list) != 0) return -errno;
  for (struct ifaddrs *i = list; i; i = i->ifa_next) {
    unsigned int need = IFF_UP | IFF_BROADCAST;
    if (!i->ifa_addr || !i->ifa_netmask ||
        i->ifa_addr->sa_family != AF_INET ||
        (i->ifa_flags & need) != need ||
        (i->ifa_flags & (IFF_LOOPBACK | IFF_POINTOPOINT)))
      continue;
    char address[INET_ADDRSTRLEN], mask[INET_ADDRSTRLEN];
    inet_ntop(AF_INET, &((struct sockaddr_in *)i->ifa_addr)->sin_addr, address,
              sizeof address);
    inet_ntop(AF_INET, &((struct sockaddr_in *)i->ifa_netmask)->sin_addr, mask,
              sizeof mask);
    int n = snprintf(out + used, (size_t)(capacity - used), "%s %s %s\n",
                     i->ifa_name, address, mask);
    if (n < 0 || n >= capacity - used) {
      out[used] = 0;
      break;
    }
    used += n;
  }
  freeifaddrs(list);
  return used;
}

// Darwin's routing message header is 92 bytes. The iOS SDK leaves out
// <net/route.h>, so the two fields used here are read by offset: the message
// length at 0 and nothing else. An IPv4 address and a link address follow.
#define ROUTE_HEADER 92
#define ROUND4(n) ((n) > 0 ? (((n) + 3) & ~3) : 4)

int p53_parse_neighbours(const uint8_t *table, size_t size, char *out,
                         int capacity) {
  size_t at = 0;
  int used = 0;
  if (capacity < 1) return -EINVAL;
  out[0] = 0;
  while (at + ROUTE_HEADER + 16 + 8 <= size) {
    uint16_t length;
    memcpy(&length, table + at, 2);
    if (length < ROUTE_HEADER || at + length > size) break;
    const uint8_t *end = table + at + length;
    const uint8_t *ip = table + at + ROUTE_HEADER;
    at += length;
    if (ip + 16 > end || ip[1] != AF_INET) continue;
    const uint8_t *link = ip + ROUND4(ip[0]);
    if (link + 8 > end || link[1] != 18) continue;  // AF_LINK on Darwin
    int name = link[5], bytes = link[6];
    const uint8_t *mac = link + 8 + name;
    if (bytes != 6 || mac + 6 > end) continue;
    if (!(mac[0] | mac[1] | mac[2] | mac[3] | mac[4] | mac[5])) continue;
    // iOS 11 to 26 put this placeholder in place of every address.
    if (mac[0] == 2 && !(mac[1] | mac[2] | mac[3] | mac[4] | mac[5])) continue;
    if (mac[0] & 1) continue;  // multicast and broadcast
    int n = snprintf(out + used, (size_t)(capacity - used),
                     "%d.%d.%d.%d %02x:%02x:%02x:%02x:%02x:%02x\n", ip[4],
                     ip[5], ip[6], ip[7], mac[0], mac[1], mac[2], mac[3],
                     mac[4], mac[5]);
    if (n < 0 || n >= capacity - used) {
      out[used] = 0;
      break;
    }
    used += n;
  }
  return used;
}

int p53_neighbours(char *out, int capacity) {
  if (capacity < 1) return -EINVAL;
  out[0] = 0;
#ifdef __APPLE__
  // CTL_NET, PF_ROUTE, 0, AF_INET, NET_RT_FLAGS, RTF_LLINFO
  int name[6] = {4, 17, 0, AF_INET, 2, 0x400};
  size_t size = 0;
  if (sysctl(name, 6, NULL, &size, NULL, 0) != 0) return -errno;
  if (!size) return 0;
  size += size / 4;
  uint8_t *table = malloc(size);
  if (!table) return -ENOMEM;
  if (sysctl(name, 6, table, &size, NULL, 0) != 0) {
    int error = errno;
    free(table);
    return -error;
  }
  int used = p53_parse_neighbours(table, size, out, capacity);
  free(table);
  return used;
#else
  return 0;
#endif
}
