/** Live smoke for the slidphi-services stdio MCP server.
 * Skips (does not fail) when the public x402 health door is unreachable,
 * since server.js correctly fails fast at startup in that case.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const HEALTH = "https://rider-x402.fly.dev/health";

async function x402Up() {
  try {
    const r = await fetch(HEALTH);
    return r.status === 200;
  } catch {
    return false;
  }
}

test("stdio handshake returns a non-empty tool list", async (t) => {
  if (!(await x402Up())) {
    t.skip("x402 health door unreachable; server fail-fast is the contract");
    return;
  }
  const child = spawn(process.execPath, ["server.js"], {
    cwd: new URL("..", import.meta.url),
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buf = "";
  const waitFor = (needle, ms) =>
    new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error("timeout waiting for " + needle)), ms);
      const on = () => {
        if (buf.includes(needle)) {
          clearTimeout(to);
          resolve();
        }
      };
      child.stdout.on("data", (d) => {
        buf += d.toString();
        on();
      });
    });
  try {
    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "smoke", version: "0.0.1" },
        },
      }) + "\n"
    );
    await waitFor('"id":1', 15000);
    child.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n"
    );
    child.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) + "\n"
    );
    await waitFor('"id":2', 15000);
    const line = buf.split("\n").find((l) => l.includes('"id":2'));
    const msg = JSON.parse(line);
    assert.ok(Array.isArray(msg.result.tools), "tools array");
    assert.ok(msg.result.tools.length > 0, "at least one tool");
  } finally {
    child.kill();
  }
});
