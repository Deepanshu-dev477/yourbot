import base from "@yourbot/config/eslint";

export default [
  ...base,
  {
    // Node build script: Node globals, and printing the size report is its job.
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: { URL: "readonly", process: "readonly", console: "readonly" },
    },
    rules: { "no-console": "off" },
  },
];
