import { connects, halt, OPEN, type Engine } from "./engine";
export type PortInfo = { name: string; risk?: string };
const plain = "Sends passwords without encryption.";
export const known: Record<number, PortInfo> = {
  21: { name: "FTP file transfer", risk: plain },
  22: { name: "SSH remote login" },
  23: {
    name: "Telnet remote login",
    risk: plain + " Attackers look for this first. Turn it off on the device.",
  },
  25: { name: "SMTP mail" },
  53: { name: "DNS" },
  80: { name: "Web page" },
  81: { name: "Web page, often a camera or recorder" },
  88: { name: "Kerberos" },
  110: { name: "POP3 mail", risk: plain },
  111: { name: "RPC portmapper" },
  135: { name: "Windows RPC" },
  139: { name: "Windows file sharing (old)" },
  143: { name: "IMAP mail" },
  161: { name: "SNMP" },
  389: { name: "LDAP directory" },
  443: { name: "Secure web page" },
  445: { name: "Windows or Mac file sharing" },
  465: { name: "Secure SMTP mail" },
  515: { name: "Printer (LPD)" },
  548: { name: "Apple file sharing (AFP)" },
  554: {
    name: "Video stream (RTSP)",
    risk: "A camera or recorder streams video here. Make sure it asks for a password.",
  },
  587: { name: "Mail submission" },
  631: { name: "Printer (IPP)" },
  873: { name: "rsync" },
  902: { name: "VMware" },
  993: { name: "Secure IMAP mail" },
  995: { name: "Secure POP3 mail" },
  1080: { name: "SOCKS proxy" },
  1194: { name: "OpenVPN" },
  1433: { name: "Microsoft SQL Server" },
  1723: { name: "PPTP VPN", risk: "PPTP is broken. Use a newer VPN type." },
  1883: {
    name: "MQTT smart home messages",
    risk: "Unencrypted. Check that it asks for a password.",
  },
  2049: { name: "NFS file sharing" },
  2323: {
    name: "Telnet on a second port",
    risk: plain + " Often left open on cheap smart devices.",
  },
  2375: {
    name: "Docker control",
    risk: "Anyone on this network can take over the machine through it.",
  },
  3000: { name: "Web app" },
  3283: { name: "Apple Remote Desktop" },
  3306: { name: "MySQL database" },
  3389: {
    name: "Windows Remote Desktop",
    risk: "Keep it inside your network and use a strong password.",
  },
  4070: { name: "Spotify Connect" },
  5000: { name: "Web app or AirPlay" },
  5001: { name: "Secure web app" },
  5060: { name: "SIP phone calls" },
  5357: { name: "Windows device discovery" },
  5432: { name: "PostgreSQL database" },
  5555: {
    name: "Android debugging",
    risk: "Anyone on this network can control the device. Turn off ADB over network.",
  },
  5900: {
    name: "Screen sharing (VNC)",
    risk: "Check that it asks for a strong password.",
  },
  5985: { name: "Windows remote management" },
  6379: {
    name: "Redis database",
    risk: "Often has no password.",
  },
  6466: { name: "Android TV remote" },
  6881: { name: "BitTorrent" },
  7000: { name: "AirPlay" },
  7547: {
    name: "Provider remote management (TR-069)",
    risk: "Meant for your internet provider. It should not be open to the internet.",
  },
  8000: { name: "Web app, or a video recorder" },
  8006: { name: "Proxmox" },
  8008: { name: "Google Cast" },
  8009: { name: "Google Cast" },
  8053: { name: "port53 speed server" },
  8060: { name: "Roku" },
  8080: { name: "Web page (second port)" },
  8123: { name: "Home Assistant" },
  8291: { name: "MikroTik router control" },
  8443: { name: "Secure web page (second port)" },
  8554: {
    name: "Video stream (RTSP)",
    risk: "Make sure it asks for a password.",
  },
  8883: { name: "Secure MQTT" },
  8888: { name: "Web app" },
  9000: { name: "Web app" },
  9090: { name: "Web app" },
  9100: { name: "Printer (raw)" },
  9200: { name: "Elasticsearch", risk: "Often has no password." },
  10000: { name: "Webmin" },
  27017: { name: "MongoDB database", risk: "Often has no password." },
  32400: { name: "Plex" },
  34567: {
    name: "Video recorder (DVR)",
    risk: "Used by recorders with a history of weak passwords.",
  },
  37777: { name: "Dahua camera or recorder" },
  49152: { name: "UPnP" },
  51820: { name: "WireGuard" },
  62078: { name: "iPhone or iPad sync" },
};
export const portName = (port: number) =>
  known[port]?.name ?? "Unknown service";
export const common = Object.keys(known).map(Number);
/** "80, 443, 8000-8100" */
export function parsePorts(text: string) {
  const out = new Set<number>();
  for (const part of text.split(/[\s,]+/).filter(Boolean)) {
    const m = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(part);
    const a = Number(m?.[1]),
      b = Number(m?.[2] ?? m?.[1]);
    if (!m || a < 1 || b > 65535 || b < a)
      throw Error("Use ports like 80, 443 or 8000-8100.");
    for (let p = a; p <= b; p++) out.add(p);
  }
  if (!out.size) throw Error("Enter at least one port.");
  return [...out].sort((a, b) => a - b);
}
const target = (address: string, port: number) => address + " " + port;
export async function scanPorts(
  engine: Engine,
  address: string,
  ports: number[],
  signal: AbortSignal,
  progress: (open: number[], done: number) => void,
  timeout = 700,
) {
  const open: number[] = [];
  let refused = 0,
    silent = 0;
  for (let i = 0; i < ports.length; i += 128) {
    halt(signal);
    const part = ports.slice(i, i + 128);
    let result = await connects(
      engine,
      part.map((p) => target(address, p)),
      timeout,
      64,
    );
    // A full batch of silence is worth one slower look at the likely ports.
    const again = part.filter((p, j) => result[j].state === 0 && known[p]);
    const slow = new Map<number, number>();
    if (again.length) {
      halt(signal);
      (
        await connects(
          engine,
          again.map((p) => target(address, p)),
          timeout * 2,
          64,
        )
      ).forEach((r, j) => slow.set(again[j], r.state));
    }
    part.forEach((p, j) => {
      const state = slow.get(p) ?? result[j].state;
      if (state === OPEN) open.push(p);
      else if (state === 2) refused++;
      else silent++;
    });
    progress([...open], Math.min(1, (i + 128) / ports.length));
  }
  halt(signal);
  return { open, refused, silent };
}
