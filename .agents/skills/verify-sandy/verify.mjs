#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

async function doctor(page, scenario) {
  await page.getByRole("button", { name: "Testing mode", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.sandyTesting.scenario), scenario);
  const expected = {
    ready: "Open web",
    empty: "Room for your next project",
    error: /Could not reach the sandbox daemon\./,
    setup: "Install the sbx CLI",
    login: "Sign in to Docker",
    restart: "Docker Sandboxes needs to restart.",
    clipboard: "Paste screenshots into agent chats",
  };
  if (scenario === "ready") {
    for (const name of [expected.ready, "Start experiments"]) {
      await page.getByRole("button", { name, exact: true }).waitFor();
    }
    assert.equal(await page.getByRole("button", { name: /update available/ }).count(), 0);
  } else if (scenario === "update") {
    await page.getByRole("button", { name: /update available.*Open Settings to update/ }).waitFor();
  } else {
    await page.getByText(expected[scenario], { exact: true }).waitFor();
  }
  const calls = await page.evaluate(() => window.sandyTesting.calls);
  assert(calls.includes("check_setup"));
  if (!["setup", "login"].includes(scenario)) assert(calls.includes("sandboxes"));
  if (scenario === "clipboard") assert(calls.includes("get_preferences"));
}

async function stopWeb({ page, capture, report }) {
  const details = page.getByRole("complementary", { name: "Sandbox details" });
  const row = page.getByRole("button", { name: /\bweb\b.*claude-code/i });
  await details.getByRole("heading", { name: "web", exact: true }).waitFor();
  await row.getByText("Running", { exact: true }).waitFor();
  await capture("before");
  report.action = "Click Stop in web's inspector";
  const stop = details.getByRole("button", { name: "Stop", exact: true });
  await stop.click();
  await page.getByText("Stopped web.", { exact: true }).waitFor();
  await row.getByText("Stopped", { exact: true }).waitFor();
  await details.getByText("Stopped", { exact: true }).waitFor();
  assert.equal(await stop.count(), 0);
  assert(await details.getByRole("button", { name: "Start sandbox" }).isEnabled());
  const calls = await page.evaluate(() => window.sandyTesting.calls);
  assert(
    calls.includes("stop_sandbox") &&
      calls.lastIndexOf("sandboxes") > calls.indexOf("stop_sandbox"),
  );
  await capture("after");
}

export async function withSandy(scenario, drive) {
  const dir = await mkdtemp(join(tmpdir(), "sandy-proof-"));
  console.log("Evidence:", dir);
  const report = { scenario, errors: [], externalRequests: [], ok: false };
  let server, browser, page;
  const capture = (name) => page.screenshot({ path: join(dir, `${name}.png`) });
  try {
    // Let the OS bind a free port atomically. No shell process or shared browser to kill.
    server = await createServer({
      root: fileURLToPath(new URL("../../../", import.meta.url)),
      server: { host: "127.0.0.1", port: 0, hmr: false },
      logLevel: "error",
    });
    await server.listen();
    const url = new URL(server.resolvedUrls.local[0]);
    url.searchParams.set("testing", scenario);
    report.url = url.href;
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
    page.setDefaultTimeout(15000);
    page.on("pageerror", (error) => report.errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") report.errors.push(message.text());
    });
    await page.context().route("**/*", (route) => {
      const request = new URL(route.request().url());
      if (request.origin === url.origin) return route.continue();
      report.externalRequests.push(request.origin);
      return route.abort();
    });
    await page.goto(url.href);
    await doctor(page, scenario);
    assert.deepEqual(report.errors, []);
    console.log("Doctor passed:", scenario);
    if (drive) await drive({ page, capture, report });
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.externalRequests, []);
    report.ok = true;
  } catch (error) {
    report.failure = String(error);
    if (page) await capture("failure").catch(() => {});
    throw error;
  } finally {
    if (page) report.calls = await page.evaluate(() => window.sandyTesting?.calls).catch(() => []);
    await Promise.all([
      browser?.close(),
      server?.close(),
      writeFile(join(dir, "report.json"), JSON.stringify(report, null, 2)),
    ]);
  }
  console.log("PASS", report.action ?? scenario);
  return report;
}

if (import.meta.main) {
  const [command, scenario = "ready", ...extra] = process.argv.slice(2);
  if (command === undefined) await withSandy("ready", stopWeb);
  else if (command === "doctor" && !extra.length) await withSandy(scenario);
  else throw new Error("Usage: node verify.mjs [doctor [scenario]]");
}
