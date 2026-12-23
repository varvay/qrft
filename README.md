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

[MIT](LICENSE). Libraries used by this project keep their own licenses.

## Disclaimer

QRFT is provided as is, without any warranty. You use it at your own risk, and you alone are responsible for what you transfer with it and for following every law, regulation and policy that applies to you, wherever you are.

To the fullest extent the law allows, the authors are not liable for any damage, loss, misuse or unlawful use of this software or its code. By using, copying, changing or sharing it, you accept this and the terms of the license.
