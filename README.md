# QRFT

Transfer files between devices using QR codes, with no network or other connection between them.

The sender shows a file as a stream of changing QR codes, or as an animated GIF of them. The reader scans them from another screen with a camera and rebuilds the file.

## Run

```sh
npm install
npm run dev -- --host
```

Open the printed HTTPS address on each device and accept the certificate warning. Browsers only allow camera access over HTTPS or on localhost.

`npm run build` creates `dist/index.html`, a single file that works offline. On a computer you can open it straight from disk.

## Test

```sh
npm test
```

`npm run benchmark` compares transfer times and `npm run benchmark:reading` tests several codes at once, see [`benchmark/`](benchmark/README.md).

The frame format is described in [`src/protocol.js`](src/protocol.js).

## License

Copyright 2026 varvay. Licensed under the [Apache License 2.0](LICENSE). Libraries used by this project keep their own licenses.

You use this project at your own risk. The authors are not liable for damage, misuse or unlawful use, as far as the law allows: see sections 7 and 8 of the license. The app also asks everyone to accept its [terms of use](TERMS.md) before they start.
