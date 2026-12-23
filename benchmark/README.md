# Benchmark

Compares how long a transfer takes with the looping GIF and with live codes.

```sh
npm run benchmark
```

It takes about a minute. It sends real frames through the real decoder and checks that every file arrives identical. Only the camera is simulated: each code is missed with a given chance, from a fixed seed, so every run gives the same numbers. Drawing, displaying and reading the images are not part of it.

The file it sends is [`data/random-1mb.bin`](data/random-1mb.bin), made by `node benchmark/make-data.js`. Larger files repeat it.

"Extra codes read" is how many more codes the reader caught than the file needs, mostly repeats.

## Results

15 codes per second, median of 3 runs

| File | Camera | GIF | Live | Time saved | GIF: extra codes read | Live: extra codes read |
|---|---|---|---|---|---|---|
| 1 MB | none missed | 53 s | 53 s | 0% | 0% | 0% |
| 1 MB | 10% missed | 60 s | 60 s | 0% | 0% | 0% |
| 1 MB | 30% missed | 76 s | 76 s | 0% | 0% | 0% |
| 1 MB | 42% missed | 108 s | 93 s | 15% | 18% | 0% |
| 1 MB | 10% missed, and 10 s of every minute | 80 s | 80 s | 0% | 0% | 1% |
| 13.4 MB | none missed | 11.9 min | 11.9 min | 0% | 0% | 0% |
| 13.4 MB | 10% missed | 13.5 min | 13.5 min | 0% | 2% | 2% |
| 13.4 MB | 30% missed | 17.3 min | 17.3 min | 0% | 2% | 2% |
| 13.4 MB | 42% missed | 25.4 min | 21.2 min | 16% | 23% | 3% |
| 13.4 MB | 10% missed, and 10 s of every minute | 16.2 min | 16.2 min | 0% | 1% | 1% |
