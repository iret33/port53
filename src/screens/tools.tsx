import React from "react";
import { useApp, type Tool } from "../app";
import type { IconName } from "../ui/icons";
import { Card, Heading, Item } from "../ui/kit";
const groups: [string, [Tool, IconName, string, string][]][] = [
  [
    "Is it working?",
    [
      ["services", "list", "Services", "Is it down, or just you?"],
      ["ping", "pulse", "Ping", "How fast and steady something answers"],
      ["route", "route", "Route", "Every stop between you and a server"],
      [
        "monitor",
        "clock",
        "Dropout watch",
        "Catch cuts and see whose side failed",
      ],
      ["rooms", "room", "Room comparison", "Find where your Wi-Fi is weak"],
    ],
  ],
  [
    "Look closer",
    [
      ["ports", "door", "Ports", "What a device leaves open"],
      ["website", "lock", "Website", "Certificate, server and response"],
      ["records", "book", "DNS records", "Addresses, mail and text records"],
      ["whois", "search", "Whois", "Who holds a domain or address"],
      ["address", "globe", "My addresses", "Inside and outside"],
    ],
  ],
  [
    "Handy",
    [
      ["qr", "qr", "Wi-Fi code", "Let guests join without typing"],
      ["wake", "power", "Wake a computer", "Start one that sleeps"],
      ["subnet", "calculator", "Subnet calculator", "Ranges and masks"],
      ["history", "clock", "History", "Results, trends and reports"],
    ],
  ],
];
export function ToolsScreen() {
  const app = useApp();
  return (
    <>
      {groups.map(([title, items]) => (
        <React.Fragment key={title}>
          <Heading>{title}</Heading>
          <Card flush gap={0}>
            {items.map(([id, icon, name, detail], i) => (
              <Item
                key={id}
                icon={icon}
                title={name}
                detail={detail}
                onPress={() => app.open(id)}
                last={i === items.length - 1}
              />
            ))}
          </Card>
        </React.Fragment>
      ))}
    </>
  );
}
