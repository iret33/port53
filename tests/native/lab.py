#!/usr/bin/env python3
"""Runs tests/native/lab.test.ts inside a private three-network lab.

phone 10.53.0.9 --- home 10.53.0.1 (router, printer, PC, camera) --- isp 10.54.0.2

Linux and root only. Needs `pip install pyroute2` and `nsenter`. Touches no
real network: everything lives in network namespaces that it deletes again.
"""
import os
import subprocess
import sys
from pyroute2 import IPRoute, NetNS, netns

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
NAMES = ["p53phone", "p53home", "p53isp"]


def enter(name, *command, **kw):
    return subprocess.Popen(["nsenter", f"--net=/var/run/netns/{name}", *command], **kw)


def clean():
    for name in NAMES:
        if name in netns.listnetns():
            netns.remove(name)


clean()
house = None
try:
    ns = {name: NetNS(name) for name in NAMES}
    with IPRoute() as ip:
        for a, b, left, right in [("p0", "h0", "p53phone", "p53home"), ("h1", "i0", "p53home", "p53isp")]:
            ip.link("add", ifname=a, kind="veth", peer={"ifname": b})
            ip.link("set", index=ip.link_lookup(ifname=a)[0], net_ns_fd=left)
            ip.link("set", index=ip.link_lookup(ifname=b)[0], net_ns_fd=right)
    plan = [
        ("p53phone", "p0", ["10.53.0.9"]),
        ("p53home", "h0", ["10.53.0.1", "10.53.0.20", "10.53.0.31", "10.53.0.40", "10.53.0.50"]),
        ("p53home", "h1", ["10.54.0.1"]),
        ("p53isp", "i0", ["10.54.0.2"]),
    ]
    for name, link, addresses in plan:
        n = ns[name]
        n.link("set", index=n.link_lookup(ifname="lo")[0], state="up")
        i = n.link_lookup(ifname=link)[0]
        n.link("set", index=i, state="up")
        for address in addresses:
            n.addr("add", index=i, address=address, prefixlen=24, broadcast=address.rsplit(".", 1)[0] + ".255")
    ns["p53phone"].route("add", dst="0.0.0.0/0", gateway="10.53.0.1")
    ns["p53isp"].route("add", dst="0.0.0.0/0", gateway="10.54.0.1")
    enter("p53home", "sh", "-c", "echo 1 > /proc/sys/net/ipv4/ip_forward").wait()
    enter("p53phone", "sh", "-c", "echo '0 65535' > /proc/sys/net/ipv4/ping_group_range").wait()
    house = enter("p53home", "node", "tests/native/house.mjs", cwd=ROOT, stdout=subprocess.PIPE)
    house.stdout.readline()
    test = enter(
        "p53phone", "node_modules/.bin/tsx", "--test", "tests/native/lab.test.ts",
        cwd=ROOT, env={**os.environ, "PORT53_LAB": "1"},
    )
    sys.exit(test.wait())
finally:
    if house:
        house.kill()
    clean()
