import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // Tauri potřebuje pevný port a nechce mazat terminál.
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  // Relativní cesty: stejný build funguje v desktopu i na GitHub Pages (/ak-leady/).
  base: './',
  build: { target: 'es2022' },
})
