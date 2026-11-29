// Build-time secrets. Read from .env.local, which is gitignored.
import { readFileSync } from "node:fs";

export function envLocal(key) {
  try {
    const line = readFileSync(".env.local", "utf8")
      .split("\n")
      .find((l) => l.trim().startsWith(key + "="));
    return line ? line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "") : "";
  } catch {
    return "";
  }
}

export function firebaseConfigDefine() {
  const raw = envLocal("FIREBASE_CONFIG");
  if (!raw) {
    console.warn(
      "no FIREBASE_CONFIG in .env.local — the build will run but Firebase calls will not.\n" +
      "  copy firebase-config.example.json into .env.local as one line: FIREBASE_CONFIG={...}"
    );
    return "null";
  }
  try {
    return JSON.stringify(JSON.parse(raw));
  } catch {
    console.warn("FIREBASE_CONFIG in .env.local is not valid JSON — ignoring it");
    return "null";
  }
}
