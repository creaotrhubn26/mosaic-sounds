import path from "node:path";
import { defineConfig } from "vitest/config";

const stub = path.resolve(__dirname, "test/native-stub.ts");

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${path.resolve(__dirname)}/` },
      { find: /^(react-native|@react-native-async-storage\/async-storage|expo-linking|expo-web-browser|expo-constants)$/, replacement: stub },
    ],
  },
  test: { include: ["test/**/*.test.ts"] },
});
