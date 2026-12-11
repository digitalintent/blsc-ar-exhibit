// ESLint configuration for all TypeScript in the repo.
// Kept close to the recommended defaults: the goal is catching mistakes,
// not enforcing a personal style (Prettier handles formatting).
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    // data/ holds local config, logs and the kiosk browser's profile (pnpm exhibit).
    ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**", "vision/**", "data/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // Allow intentionally unused arguments when prefixed with an underscore.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
);
