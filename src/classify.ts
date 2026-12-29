import type { Service } from "./engine";
export type Kind =
  | "router"
  | "phone"
  | "tablet"
  | "computer"
  | "tv"
  | "speaker"
  | "printer"
  | "camera"
  | "storage"
  | "console"
  | "light"
  | "home"
  | "watch"
  | "server"
  | "unknown";
export const kindName: Record<Kind, string> = {
  router: "Router",
  phone: "Phone",
  tablet: "Tablet",
  computer: "Computer",
  tv: "TV or streamer",
  speaker: "Speaker",
  printer: "Printer",
  camera: "Camera",
  storage: "Network storage",
  console: "Game console",
  light: "Light",
  home: "Smart home",
  watch: "Watch",
  server: "Server",
  unknown: "Unknown device",
};
export type Clues = {
  router?: boolean;
  self?: "phone" | "tablet";
  services: Service[];
  ports: number[];
  names: string[];
  vendor?: string;
  /** Text the device publishes about itself: UPnP, web page title, banner. */
  text: string[];
};
// Service types port53 declares to iOS. Only declared types can be browsed.
export const serviceTypes: Record<string, string> = {
  "_airplay._tcp": "AirPlay",
  "_raop._tcp": "AirPlay audio",
  "_companion-link._tcp": "Apple device link",
  "_googlecast._tcp": "Google Cast",
  "_androidtvremote2._tcp": "Android TV",
  "_amzn-wplay._tcp": "Fire TV",
  "_spotify-connect._tcp": "Spotify Connect",
  "_sonos._tcp": "Sonos",
  "_hap._tcp": "HomeKit",
  "_matter._tcp": "Matter",
  "_hue._tcp": "Philips Hue",
  "_esphomelib._tcp": "ESPHome",
  "_shelly._tcp": "Shelly",
  "_home-assistant._tcp": "Home Assistant",
  "_mqtt._tcp": "MQTT",
  "_ipp._tcp": "Printing",
  "_ipps._tcp": "Secure printing",
  "_pdl-datastream._tcp": "Printing (raw)",
  "_scanner._tcp": "Scanner",
  "_uscan._tcp": "Scanner",
  "_smb._tcp": "File sharing",
  "_afpovertcp._tcp": "Apple file sharing",
  "_ssh._tcp": "SSH",
  "_sftp-ssh._tcp": "SFTP",
  "_rfb._tcp": "Screen sharing",
  "_workstation._tcp": "Linux computer",
  "_http._tcp": "Web page",
  "_https._tcp": "Secure web page",
  "_rtsp._tcp": "Video stream",
  "_axis-video._tcp": "Axis camera",
  "_nvstream._tcp": "Game streaming",
  "_plexmediasvr._tcp": "Plex",
};
const rules: [Kind, RegExp][] = [
  [
    "printer",
    /\b(printer|laserjet|officejet|deskjet|envy photo|ecotank|pixma|workforce|brother (hl|mfc|dcp)|imageclass)/i,
  ],
  [
    "camera",
    /\b(ip ?cam(era)?|webcam|hikvision|dahua|reolink|foscam|amcrest|ezviz|wyze ?cam|tapo ?c\d|nvr|dvr|netwave|onvif|doorbell|yi iot)/i,
  ],
  [
    "console",
    /\b(playstation|ps[45]\b|xbox|nintendo|switch console|steam ?deck)/i,
  ],
  ["watch", /\b(apple ?watch|galaxy watch|watch\d+,)/i],
  ["tablet", /\bipad|galaxy[- ]tab|\btablet\b/i],
  [
    "phone",
    /\biphone|\bandroid[-_ ]|galaxy[- ]?[sazm]\d|\bpixel[- ]?\d|\bredmi|\boneplus|\bhuawei[- ]p\d|\bphone\b/i,
  ],
  [
    "tv",
    /\b(apple ?tv|bravia|smart ?tv|\btv\b|roku|chromecast|fire ?tv|aft[a-z]{1,3}\b|webos|tizen|shield android|set-?top)/i,
  ],
  [
    "speaker",
    /\b(homepod|audioaccessory|sonos|echo(\s|-|$)|google home|nest (mini|audio|hub)|soundbar|soundtouch|bose|denon|yamaha|speaker)/i,
  ],
  ["light", /\b(hue|bulb|lifx|nanoleaf|yeelight|wled|light ?strip|lamp)\b/i],
  [
    "storage",
    /\b(synology|diskstation|qnap|truenas|freenas|unraid|my ?cloud|readynas|\bnas\b)/i,
  ],
  [
    "home",
    /\b(home ?assistant|homebridge|shelly|tasmota|esphome|esp[-_ ]?(32|8266|home)|tuya|sonoff|smart ?plug|thermostat|ecobee|irobot|roomba|roborock|vacuum|zigbee|switchbot|aqara)/i,
  ],
  [
    "computer",
    /\b(mac ?book|imac|mac ?mini|mac ?studio|mac ?pro|desktop-[a-z0-9]{5,}|laptop|thinkpad|windows|\bpc\b|surface)/i,
  ],
  [
    "router",
    /\b(router|gateway|openwrt|friendlywrt|mikrotik|routeros|unifi|ubiquiti|edgerouter|fritz!?box|access ?point|mesh|deco\b|orbi|eero|asuswrt|dd-wrt|huawei hg|zte f\d)/i,
  ],
  [
    "server",
    /\b(raspberry ?pi|raspbian|pi-?hole|ubuntu|debian|proxmox|esxi|docker|linux)\b/i,
  ],
];
const vendors: [Kind, RegExp][] = [
  [
    "camera",
    /hikvision|dahua|reolink|axis communications|foscam|amcrest|wyze|ezviz|hanwha|vivotek/i,
  ],
  [
    "printer",
    /brother industries|seiko epson|canon|lexmark|kyocera|xerox|ricoh/i,
  ],
  ["console", /nintendo|sony interactive/i],
  ["speaker", /sonos|bose|harman/i],
  ["light", /signify|philips lighting|lifx|nanoleaf|yeelight/i],
  ["storage", /synology|qnap|western digital/i],
  ["tv", /roku|vizio|hisense|tcl/i],
  [
    "router",
    /tp-?link|netgear|ubiquiti|mikrotik|zte|arris|sagemcom|eero|d-link|zyxel|ruckus|aruba/i,
  ],
  ["server", /raspberry pi|friendlyelec|vmware|super micro/i],
  ["home", /espressif|tuya|shelly|allterco|itead|ecobee|irobot|roborock/i],
  [
    "computer",
    /intel corporate|dell|lenovo|hewlett|micro-star|gigabyte|asustek|liteon|azurewave/i,
  ],
];
const model = (id: string): Kind | undefined =>
  /^iphone/i.test(id)
    ? "phone"
    : /^ipad/i.test(id)
      ? "tablet"
      : /^(macbook|imac|mac\d|macmini|macpro|mac1)/i.test(id)
        ? "computer"
        : /^appletv/i.test(id)
          ? "tv"
          : /^audioaccessory/i.test(id)
            ? "speaker"
            : /^watch/i.test(id)
              ? "watch"
              : undefined;
/** Best guess at what a device is, with the clues that led there. */
export function classify(c: Clues): { kind: Kind; why: string } {
  const has = (t: string) => c.services.some((s) => s.type.startsWith(t));
  const port = (...p: number[]) => p.some((x) => c.ports.includes(x));
  if (c.self) return { kind: c.self, why: "This device" };
  if (c.router) return { kind: "router", why: "Your phone's way out" };
  for (const s of c.services)
    for (const key of ["model", "am", "rpMd", "md", "ty"]) {
      const kind = s.txt[key] && model(s.txt[key]);
      if (kind) return { kind, why: "Model " + s.txt[key] };
    }
  const said = [
    ...c.names,
    ...c.services.map((s) =>
      [s.name, s.txt.md, s.txt.ty, s.txt.fn, s.txt.model].join(" "),
    ),
    ...c.text,
  ];
  if (has("_ipp") || has("_pdl") || has("_scanner") || has("_uscan"))
    return { kind: "printer", why: "Offers printing" };
  if (has("_axis-video")) return { kind: "camera", why: "Offers camera video" };
  for (const [kind, rule] of rules)
    for (const text of said) {
      const m = rule.exec(text);
      if (m) return { kind, why: "Calls itself “" + m[0].trim() + "”" };
    }
  if (has("_hue")) return { kind: "light", why: "Philips Hue bridge" };
  if (has("_androidtvremote2") || has("_amzn-wplay"))
    return { kind: "tv", why: "Offers a TV remote service" };
  if (has("_sonos")) return { kind: "speaker", why: "Sonos service" };
  if (has("_googlecast")) return { kind: "tv", why: "Accepts Google Cast" };
  if (has("_hap") || has("_matter") || has("_esphomelib") || has("_shelly"))
    return { kind: "home", why: "Offers smart home control" };
  if (port(9100, 515)) return { kind: "printer", why: "Printer port open" };
  if (port(554, 8554, 34567, 37777))
    return { kind: "camera", why: "Video stream port open" };
  if (port(8009, 8060, 6466)) return { kind: "tv", why: "Casting port open" };
  for (const [kind, rule] of vendors)
    if (c.vendor && rule.test(c.vendor))
      return { kind, why: "Made by " + c.vendor };
  if (port(62078)) return { kind: "phone", why: "iPhone or iPad sync port" };
  if (
    has("_workstation") ||
    has("_smb") ||
    has("_afp") ||
    has("_rfb") ||
    port(445, 3389, 5900, 139)
  )
    return { kind: "computer", why: "Shares files or its screen" };
  if (has("_spotify-connect") || has("_raop"))
    return { kind: "speaker", why: "Plays audio" };
  if (has("_airplay")) return { kind: "tv", why: "Accepts AirPlay" };
  if (port(1883, 8123, 8883))
    return { kind: "home", why: "Smart home port open" };
  if (has("_ssh") || port(22)) return { kind: "server", why: "Accepts SSH" };
  return { kind: "unknown", why: "It shares very little about itself" };
}
/** Things worth looking at if you didn't put a camera there yourself. */
export function cameraSigns(kind: Kind, c: Pick<Clues, "ports" | "vendor">) {
  const signs: string[] = [];
  if (kind === "camera") signs.push("Identifies as a camera or recorder");
  if (c.ports.some((p) => p === 554 || p === 8554))
    signs.push("Offers a video stream");
  if (c.ports.some((p) => p === 34567 || p === 37777))
    signs.push("Uses a port common on video recorders");
  if (c.vendor && vendors[0][1].test(c.vendor))
    signs.push("Made by " + c.vendor + ", which makes cameras");
  return signs;
}
