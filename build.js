// Runs on Render before the site is published (Build Command: node build.js).
// It reads your Firebase settings from Render environment variables and writes config.js.
const fs = require("fs");

const names = {
  apiKey: "FIREBASE_API_KEY",
  authDomain: "FIREBASE_AUTH_DOMAIN",
  projectId: "FIREBASE_PROJECT_ID",
  storageBucket: "FIREBASE_STORAGE_BUCKET",
  messagingSenderId: "FIREBASE_MESSAGING_SENDER_ID",
  appId: "FIREBASE_APP_ID"
};

const config = {};
const missing = [];
for (const key in names) {
  const value = (process.env[names[key]] || "").trim();
  if (!value) missing.push(names[key]);
  config[key] = value;
}

if (missing.length) {
  console.error("Missing environment variables: " + missing.join(", "));
  process.exit(1);
}

fs.writeFileSync("config.js", "export const firebaseConfig = " + JSON.stringify(config, null, 2) + ";\n");
console.log("config.js written from environment variables");

// trade.html is always a fresh copy of the chart page plus trade.js
const page = fs.readFileSync("index.html", "utf8"), tag = '<script src="trade.js" defer></script>\n';
const at = page.lastIndexOf("</body>");
fs.writeFileSync("trade.html", at < 0 ? page + tag : page.slice(0, at) + tag + page.slice(at));
console.log("trade.html written");
