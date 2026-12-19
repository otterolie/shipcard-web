import assert from "node:assert/strict";
import test from "node:test";
import { runLiveAudit } from "../lib/run-audit.js";
import {
  assertPublicHost,
  createSafeFetch,
  isPrivateIp,
  normalizeTargetUrl,
  UnsafeUrlError,
} from "../lib/safe-fetch.js";

test("normalizeTargetUrl prepends https and blocks private hosts, credentials, and non-web ports", () => {
  assert.equal(normalizeTargetUrl("stripe.com"), "https://stripe.com/");
  assert.equal(normalizeTargetUrl("https://example.com/docs#intro"), "https://example.com/docs");

  for (const bad of [
    "",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "http://localhost:3000",
    "http://127.0.0.1/",
    "http://169.254.169.254/latest/meta-data/",
    "https://user:pass@example.com/",
    "https://example.com:8443/",
    "http://metadata.google.internal/",
  ]) {
    assert.throws(() => normalizeTargetUrl(bad), UnsafeUrlError, `should block ${bad}`);
  }
});

test("isPrivateIp catches RFC1918, loopback, link-local, CGNAT, IPv6 ULA, and IPv4-mapped IPv6", () => {
  for (const ip of [
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
  ]) {
    assert.equal(isPrivateIp(ip), true, `${ip} must be blocked`);
  }
  assert.equal(isPrivateIp("93.184.216.34"), false);
  assert.equal(isPrivateIp("2606:2800:220:1:248:1893:25c8:1946"), false);
});

test("createSafeFetch blocks redirects targeting private IPs", async () => {
  const stubFetch = async (url) => {
    if (String(url) === "https://public.example/") {
      return new Response("", {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      });
    }
    throw new Error("should not fetch private hop");
  };
  const stubLookup = async () => [{ address: "93.184.216.34", family: 4 }];
  const safeFetch = createSafeFetch({ fetchImpl: stubFetch, lookupImpl: stubLookup });

  await assert.rejects(() => safeFetch("https://public.example/"), UnsafeUrlError);
  await assert.rejects(
    () => assertPublicHost("rebind.example", async () => [{ address: "10.0.0.1", family: 4 }]),
    UnsafeUrlError,
  );
});

test("runLiveAudit returns 11 platforms, crawler matrix, and fixes using @otterolie/shipcard", async () => {
  const html = `<!doctype html><html lang="en"><head>
    <title>Acme Demo Site</title>
    <meta property="og:title" content="Acme Demo Site" />
    <meta property="og:description" content="A fast demo site tested through the live shipcard web checker API." />
    <meta name="twitter:card" content="summary_large_image" />
  </head><body></body></html>`;

  const stubFetch = async (input) => {
    const u = String(input);
    if (u === "https://acme.example/") {
      return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
    }
    if (u === "https://acme.example/robots.txt") {
      return new Response("User-agent: OAI-SearchBot\nDisallow: /\nUser-agent: *\nAllow: /\n", { status: 200 });
    }
    return new Response("Not Found", { status: 404 });
  };

  const result = await runLiveAudit("acme.example", {
    as: "linkedin",
    fetchImpl: stubFetch,
  });

  assert.equal(result.finalUrl, "https://acme.example/");
  assert.equal(result.bot?.label, "LinkedInBot");
  assert.equal(result.platforms.length, 11);
  assert.ok(result.fixes.some((f) => f.label.toLowerCase().includes("og:image")));
  const oai = result.crawlers.find((c) => c.token === "OAI-SearchBot");
  assert.equal(oai?.allowed, false);
  const google = result.crawlers.find((c) => c.token === "Googlebot");
  assert.equal(google?.allowed, true);
});
