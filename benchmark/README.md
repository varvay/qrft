# Benchmarks

Both use synthesized data and fixed seeds, so every run reads and misses the same codes. Only the times per image depend on the computer.

## Transfer time

Compares how long a transfer takes with the looping GIF and with live codes.

```sh
npm run benchmark
```

It takes about a minute. It sends real frames through the real decoder and checks that every file arrives identical. Only the camera is simulated: each code is missed with a given chance, from a fixed seed, so every run gives the same numbers. Drawing, displaying and reading the images are not part of it.

The file it sends is [`data/random-1mb.bin`](data/random-1mb.bin), made by `node benchmark/make-data.js`. Larger files repeat it.

"Extra codes read" is how many more codes the reader caught than the file needs, mostly repeats.

### Results

15 codes per second, median of 3 runs

| File | Camera | GIF | Live | Time saved | GIF: extra codes read | Live: extra codes read |
|---|---|---|---|---|---|---|
| 1 MB | none missed | 53 s | 53 s | 0% | 0% | 0% |
| 1 MB | 10% missed | 60 s | 60 s | 0% | 0% | 0% |
| 1 MB | 30% missed | 76 s | 76 s | 0% | 0% | 0% |
| 1 MB | 42% missed | 108 s | 93 s | 14% | 18% | 0% |
| 1 MB | 10% missed, and 10 s of every minute | 80 s | 80 s | 0% | 0% | 0% |
| 13.4 MB | none missed | 12.0 min | 12.0 min | 0% | 1% | 1% |
| 13.4 MB | 10% missed | 13.2 min | 13.2 min | 0% | 0% | 0% |
| 13.4 MB | 30% missed | 17.0 min | 17.0 min | 0% | 0% | 0% |
| 13.4 MB | 42% missed | 24.6 min | 20.6 min | 16% | 19% | 0% |
| 13.4 MB | 10% missed, and 10 s of every minute | 15.9 min | 15.9 min | 0% | 0% | 0% |

## Several codes at once

Measures how many codes the reader finds when 1, 2, 6 or 8 are on screen together.

```sh
npm run benchmark:reading
```

It takes about 25 seconds. The camera images are synthesized in [`camera.js`](camera.js): the codes fill 90% of a 1920 x 1080 view, slightly turned and tilted, with weak contrast, noise and a growing blur.

### Results

1920 x 1080 images, 6 for each number

| Codes | Pixels per module | Time per image | Blur 0 px | Blur 0.5 px | Blur 1 px | Blur 1.5 px | Blur 2 px | Blur 3 px |
|---|---|---|---|---|---|---|---|---|
| 1 x 1 | 7.8 | 26 ms | 100% | 100% | 100% | 100% | 100% | 100% |
| 2 x 1 | 7.0 | 23 ms | 100% | 100% | 100% | 100% | 100% | 17% |
| 3 x 2 | 4.0 | 52 ms | 100% | 100% | 97% | 0% | 0% | 0% |
| 4 x 2 | 3.5 | 25 ms | 100% | 98% | 90% | 0% | 0% | 0% |

Two codes keep almost the full size of one. Six and eight are much smaller, so they need a sharp image. Four in a square would be as small as six, because the height of the view limits both, so the sender doesn't offer them.
