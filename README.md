# port53

A free network utility for iPhone and iPad. No ads, no account, no analytics.

- **Home:** follows your connection outward and names the first weak link: device, router, internet, DNS or websites.
- **Devices:** scans the network you are on, says what each device probably is, and marks newcomers.
- **Speed:** download, upload and delay under load, through [Measurement Lab](https://www.measurementlab.net) or your own server.
- **DNS:** compares public DNS services, checks ad blocking and looks for tampering.
- **Tools:** ping, route, ports, DNS records, Whois, certificates, dropout watch, Wake-on-LAN and more.

Only scan networks and devices that you own or have permission to check.

## Build it

You need a Mac with Xcode and CocoaPods, Node 24 and npm. Expo Go is not enough, because port53 has its own Swift and C module.

```sh
npm ci
npm run check
npm test
npx expo run:ios
```

To see every screen on invented data in a browser, run `npm run web` and add `?demo` to the address.

`ios/` is generated, so put native changes in `modules/port53` or `plugins`. To build for your own device, set your own bundle identifier, Apple team and Expo project in `app.json` and `eas.json`.

More: [architecture](ARCHITECTURE.md), [tests](TESTING.md), [known limits](KNOWN_LIMITATIONS.md).

## Your own speed server

`node scripts/server.mjs` serves test data on loopback port 8053. Put an HTTPS proxy with access control in front of it, limit requests to 8 MB, and turn off compression and caching. Then enter its address in Settings. Don't leave it open to the internet, because anyone could use up your bandwidth.

## Privacy

Scans and results stay on the device. The speed test is the exception: Measurement Lab publishes each result with the public IP address, so the app asks first. Read the [privacy policy](PRIVACY.md).

## Contributing

Issues and pull requests are welcome. Run `npm run check` and `npm test` first, and keep private addresses and device names out of issues, logs and pictures. For help with the app, see [support](SUPPORT.md).

## Licence

[MIT](LICENSE). Device maker names in `src/oui-data.ts` come from the IEEE's public list of address blocks. port53 is not connected with the companies and services that it can check.
