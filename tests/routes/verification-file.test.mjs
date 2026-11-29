import test from "node:test";
import assert from "node:assert/strict";
import { setup, req, ctx, json } from "../support/harness.mjs";
import { checkVerificationFile, supportsDnsVerification, verificationFileContent, verificationFileName } from "../../src/lib/seo/verification-file.ts";
const { GET, POST } = await import("../../src/app/api/sites/[domain]/verify/route.ts");
const TOKEN = "a".repeat(48), D = "example.com";
const answer = (body, status = 200, finalUrl) => async (url) => ({ response: new Response(null, { status }), finalUrl: finalUrl ?? url, body });
const check = (get, site = "https://www.example.com/shop") => checkVerificationFile(site, D, TOKEN, get);

test("the exact file in the top folder verifies ownership", async () => {
  let asked;
  const get = async (url) => { asked = url; return answer(`﻿${verificationFileContent(TOKEN)}\n`)(url); };
  assert.equal(await check(get), null);
  assert.equal(asked, `https://www.example.com/${verificationFileName(TOKEN)}`);
});
test("missing, changed, redirected and unreachable files are refused", async () => {
  assert.match(await check(answer("", 404)), /not found/);
  assert.match(await check(answer("seo-studio-verification=other")), /does not match/);
  assert.match(await check(answer(`<html>${verificationFileContent(TOKEN)}</html>`)), /does not match/);
  assert.match(await check(answer(verificationFileContent(TOKEN), 200, "https://evil.test/x.html")), /another domain/);
  assert.match(await check(async () => { throw new Error("offline"); }), /Could not open/);
  assert.match(await check(answer(verificationFileContent(TOKEN)), "https://evil.test"), /website's domain/);
});
test("route offers the download and rejects unknown methods", async () => {
  setup({ site: { verificationToken: TOKEN, verifiedAt: null } });
  const info = await json(await GET(req("/api/sites/example.com/verify", { method: "GET" }), ctx()));
  assert.deepEqual([info.fileName, info.fileContent], [verificationFileName(TOKEN), verificationFileContent(TOKEN)]);
  assert.equal((await POST(req("/api/sites/example.com/verify", { body: { method: "email" } }), ctx())).status, 400);
});
test("shared hosting addresses are not offered DNS verification", () => {
  for (const domain of ["seostudio.vercel.app", "me.github.io", "x.netlify.app"]) assert.equal(supportsDnsVerification(domain), false, domain);
  for (const domain of ["example.com", "shop.example.com", "myvercel.app"]) assert.equal(supportsDnsVerification(domain), true, domain);
});
