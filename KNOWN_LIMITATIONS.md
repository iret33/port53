# Known limits

1. Version 1.1 was tried in the iPhone and iPad simulators and on one iPhone. See TESTING.md for what still needs real devices.
2. Without hardware addresses a device is recognised by its Bonjour identifier, then its name, then its address. One that changes all of them looks new.
3. Phones asleep can miss a scan. Silence from a port, a router or a server is not proof that it's off.
4. iOS never gives apps the Wi-Fi channel, signal strength or a list of networks nearby. It stops checks when the app leaves the screen. An app can't block another device.
5. The interception check covers ordinary DNS on port 53 only.
6. A VPN carries every check except the scan, and the results describe the VPN.
7. The speed test needs consent, because Measurement Lab publishes the public IP address. Measurement Lab asks commercial apps to contribute.
8. The code for an optional purchase is present but not offered in the app.
9. History loads whole. The maker list has the IEEE's large blocks only, in the state of the source file.
