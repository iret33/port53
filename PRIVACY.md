# port53 privacy policy

In effect from December 29, 2026.

port53 is a network utility for iPhone and iPad, made by Sayed Abdulla Alalawi.

## In short

- No account, ads, analytics or tracking, and no server of ours. We receive none of your data.
- Scans, device names and results stay on your device, unless you share them.
- The speed test is the exception. Measurement Lab runs it and publishes each result with your public IP address. port53 asks for your agreement first.

## What stays on your device

port53 stores your settings, the devices it found, the names you gave them, rooms, your own services and your test history. They are kept until you delete them in the app or remove the app. They may be part of your device's backup. A Wi-Fi password typed for a guest code is not stored.

When you share a report or a device list, it goes only where you send it.

## What leaves your device

A network check has to contact something. Whoever answers sees your public IP address and the request, and handles both under its own privacy policy. This happens only when you start a check or open Services, which checks its list at once:

- **Connection check and dropout watch:** public addresses run by Cloudflare, and by Google and Quad9 when the first doesn't answer. The connection check also looks up and contacts Apple's website, or the server you set, and looks up example.com.
- **Device scan:** only devices on your own network.
- **DNS checks:** the DNS services shown on the screen, your current DNS, and test names run by Akamai and dnssec-failed.org. The lookups use a fixed list of well-known names and made-up names, never your browsing history.
- **Services, ping, route, ports, DNS records, Whois and website:** the services listed, or the name or address you enter. Route and DNS records also ask a public DNS service. Whois asks the public registries, without encryption.
- **Public address:** ipify.org.

## Speed test

If you agree, port53 runs the test with Measurement Lab (M-Lab), a research project in the United States. During the test it also measures the delay to a public address run by Cloudflare. M-Lab collects your public IP address, the date and time, the measurements and technical details of the connection. It estimates an approximate location from the IP address. It publishes the results and keeps them without a time limit.

M-Lab decides how this data is used and handles requests to anonymize it. See the [M-Lab privacy policy](https://www.measurementlab.net/privacy/) or write to privacy@measurementlab.net. M-Lab says that its services are not intended for anyone under 16.

You can withdraw your agreement in Settings at any time. That stops future tests until you agree again, and it does not remove results already published. You can also use a speed server of your own instead.

## Permissions

- **Local Network:** to find and test devices on your network.
- **Notifications:** only for a certificate reminder that you ask for. It is scheduled on your device.

## Apple

If you share analytics with app developers in iOS Settings, Apple may give us crash and usage reports that don't identify you.

## Changes and contact

Changes to this policy appear on this page. For questions, [open an issue](https://github.com/iret33/port53/issues). Issues are public, so leave out private details such as addresses and device names.
