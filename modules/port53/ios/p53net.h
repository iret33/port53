// port53 socket engine. Plain C on BSD sockets, so the same file is compiled
// into the iOS module and into the Linux test helper (tests/native/p53cli.c).
//
// Every call blocks its thread for at most about `timeout_ms`. Callers run it
// off the main thread. Nothing here needs root or a special entitlement:
// ICMP uses the unprivileged datagram ICMP socket.
//
// `targets` is text with one "address port" (or just "address") per line.
// Addresses are numeric. Names are resolved by the caller.
#ifndef P53NET_H
#define P53NET_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Results of p53_tcp, one per target.
enum {
  P53_SILENT = 0,      // no answer in time: filtered, asleep or absent
  P53_OPEN = 1,        // accepted the connection
  P53_REFUSED = 2,     // answered "closed", so the device is there
  P53_UNREACHABLE = 3  // the network or the system refused to send
};

// Connects to up to `count` targets, at most `width` at a time.
// Returns the number of targets handled, or a negative errno.
int p53_tcp(const char *targets, int count, int timeout_ms, int width,
            double *ms, int *state);

// One ICMP echo to each target. ms[i] is the reply time, -1 for no reply and
// -2 when the packet could not be sent.
int p53_ping(const char *targets, int count, int timeout_ms, int sequence,
             double *ms);

// Sends one UDP datagram and waits for one reply from that address and port.
// Returns the reply length, -ETIMEDOUT, or another negative errno.
int p53_udp(const char *address, int port, const uint8_t *request, int length,
            int timeout_ms, uint8_t *reply, int capacity, double *ms);

// Opens a TCP connection, sends `request` if any, reads until the peer closes,
// `capacity` is reached or time runs out. Returns bytes read or -errno.
int p53_talk(const char *address, int port, const uint8_t *request, int length,
             int timeout_ms, uint8_t *reply, int capacity);

// One traceroute probe. Returns 2 when the destination answered, 1 when a
// router on the way did, 0 on silence, or a negative errno.
int p53_hop(const char *address, int ttl, int probe, int timeout_ms,
            char *from, int capacity, double *ms);

// Broadcast-capable IPv4 interfaces that are up (Wi-Fi, Ethernet, hotspot),
// one "name address netmask" per line. Cellular and VPN links are left out.
int p53_interfaces(char *out, int capacity);

// "address hardware-address" per line from the system's neighbour table.
// iOS returns an empty table unless the app carries Apple's topology
// observation entitlement (iOS 27 and later).
int p53_neighbours(char *out, int capacity);

// Parser behind p53_neighbours, separate so it can be tested anywhere.
int p53_parse_neighbours(const uint8_t *table, size_t size, char *out,
                         int capacity);

#ifdef __cplusplus
}
#endif
#endif
