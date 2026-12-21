/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // Also expose the vars that Vercel's Supabase integration creates.
  envPrefix: ['VITE_', 'NEXT_PUBLIC_SUPABASE_'],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['tests/**/*.int.test.ts'],
    setupFiles: ['tests/setup.ts'],
    globals: true,
  },
})
