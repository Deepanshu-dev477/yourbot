import { FlatCompat } from "@eslint/eslintrc";
import base from "@yourbot/config/eslint";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

// Next's rules first; the shared TypeScript config last so its parser applies.
const config = [
  { ignores: ["next-env.d.ts", ".next/**", "playwright-report/**", "public/v1/**"] },
  ...compat.extends("next/core-web-vitals"),
  ...base,
];
export default config;
