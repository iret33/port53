# Tests

    npm run check          strict TypeScript
    npm test               logic, real loopback sockets, parsers with damaged input
    npm run test:lab       Linux as root: a pretend home in network namespaces
                           (needs pip install pyroute2)
    scripts/verify.sh      the above plus Expo Doctor, prebuild and exports
    scripts/mac.sh simulator

On a Mac, `scripts/speed-lab.sh` runs the real speed test code against a pretend server on the same Mac, so nothing is published.

`npm test` compiles p53net.c with address and undefined-behaviour checks, so a C compiler must be present.

## Only a Mac or a phone can show

1. Swift compiles, and Swift sees p53net.h through the pod's module.
2. ICMP ping and UDP traceroute on iOS. Traceroute relies on the datagram ICMP socket hearing "time exceeded".
3. The Local Network prompt: allow, deny, deny then allow in Settings. The simulator has no such prompt.
4. A scan of a real home against the router's own list, on Wi-Fi, on a hotspot, with a VPN on and on mobile data.
5. A Measurement Lab speed test beside speedtest.net, Stop in each phase, and mobile data.
6. DNS comparison, plain and encrypted, on an IPv6-only mobile network too.
7. The dropout watch while the router restarts.
8. Upgrade from build 2: history and rooms survive.
9. VoiceOver, the largest text, landscape and iPad.
