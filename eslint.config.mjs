import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import importPlugin from "eslint-plugin-import";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import unusedImports from "eslint-plugin-unused-imports";
import globals from "globals";
import tseslint from "typescript-eslint";

// Most of the codebase predates these rules. Commits and `yarn lint` go through
// scripts/lint-changed.mjs, which only fails on errors in changed lines (and on
// functions whose complexity or parameter count got worse). `yarn lint:all`
// shows the full backlog.
export default defineConfig(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/build/**",
      "**/.next/**",
      "**/coverage/**",
      "**/*.d.ts",
      "client/dist/**",
      "client/storybook-static/**",
      "client/.storybook/public/mockServiceWorker.js",
      "client/.storybook/public/showcase/**",
      "data/**",
      "docs/.vitepress/cache/**",
      "prisma/generated/**",
      "prisma/__generated__/**",
      "prisma/migrations/**",
    ],
  },

  js.configs.recommended,
  tseslint.configs.recommended,

  {
    files: ["**/*.{js,mjs,cjs,jsx,ts,tsx}"],
    languageOptions: {
      globals: globals.node,
    },
    plugins: {
      "unused-imports": unusedImports,
      import: importPlugin,
    },
    rules: {
      "unused-imports/no-unused-imports": "error",
      "import/order": [
        "error",
        {
          groups: [
            "builtin",
            "external",
            "internal",
            "parent",
            "sibling",
            "index",
          ],
          "newlines-between": "always",
          alphabetize: { order: "asc", caseInsensitive: true },
        },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],

      complexity: ["error", 15],
      "max-depth": ["error", 3],
      "max-params": ["error", 4],
      "no-nested-ternary": "error",
      "no-else-return": ["error", { allowElseIf: false }],
      "no-lonely-if": "error",
      "no-useless-return": "error",
      "no-unneeded-ternary": "error",
      "object-shorthand": "error",
      "prefer-template": "error",
      "prefer-object-spread": "error",

      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@prisma/client",
              message:
                'Import prisma from "@mirlo/prisma". Error classes come from "@prisma/client/runtime/client".',
            },
          ],
        },
      ],
    },
  },

  {
    files: ["src/**"],
    rules: {
      "no-console": "error",
    },
  },

  {
    files: ["client/**/*.{js,jsx,ts,tsx}"],
    languageOptions: {
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
  },

  {
    files: ["client/**/*.{jsx,tsx}"],
    ...jsxA11y.flatConfigs.recommended,
  },

  {
    files: ["client/**/*.{jsx,tsx}"],
    rules: {
      "jsx-a11y/no-redundant-roles": [
        "error",
        { nav: ["navigation"], ul: ["list"], ol: ["list"] },
      ],
    },
  },

  {
    files: ["client/src/**/*.{ts,tsx}"],
    ignores: ["client/src/queries/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.name=/^use(Infinite|Suspense)?Query$/][arguments.0.type='ObjectExpression']",
          message:
            "Define the query in client/src/queries/ and pass its factory to useQuery.",
        },
      ],
    },
  }
);
