import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Alvo: Safari 15 (iPadOS 15.8 do iPad Air 2). Nada de recursos CSS/JS de Safari 16+.
export default defineConfig({
  plugins: [react()],
  build: { target: ['safari15', 'es2020'], cssTarget: 'safari15', outDir: 'dist' },
  server: { host: true, port: 5173 },
})
