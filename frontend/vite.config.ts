import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The port must match the CORS origin configured in Terraform (frontend_origin).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
