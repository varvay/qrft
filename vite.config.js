import basicSsl from '@vitejs/plugin-basic-ssl';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  // Browsers only allow camera access over HTTPS or on localhost.
  plugins: [basicSsl(), viteSingleFile()],
  // Put the wasm QR reader inside the page too, so the build is one offline file.
  build: { assetsInlineLimit: Infinity },
  // Module workers don't start when the page is opened from disk.
  worker: { format: 'iife' },
});
