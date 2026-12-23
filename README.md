# QRFT

Transfer files between devices using QR codes, with no network or other connection between them.

The sender turns a file into an animated GIF of QR codes. The reader scans the GIF from another screen with a camera and rebuilds the file.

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

The frame format is described in [`src/protocol.js`](src/protocol.js).
