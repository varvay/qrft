# QRFT

Vision: allow file transfer via QR without interconnectivity.

## Sender

1. Chunk the file into small chunks within the QR size limit
2. Embed each chunk into a QR
3. Pack the QRs as a GIF with reasonable FPS

## Reader

1. Read the QRs in the GIF frame by frame
2. Decode the chunks
3. Reconstruct the file from the chunks

## Requirements

- File size limit: none, a larger file just makes a longer GIF
- QR version: 25
- Non-functional: data integrity

## Tech stack

Light-weight local browser web app for both reader and sender.
