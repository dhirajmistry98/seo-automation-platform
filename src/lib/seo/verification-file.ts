/** Ownership proof by file: the user uploads a small file we generate to the top folder of their website. */
export const verificationFileName = (token: string) => `seo-studio-${token.slice(0, 16)}.html`;
export const verificationFileContent = (token: string) => `seo-studio-verification=${token}`;

/** Addresses on a hosting company's shared domain: their owners cannot add DNS records. */
const SHARED_HOSTS = /\.(vercel\.app|netlify\.app|github\.io|pages\.dev|web\.app|firebaseapp\.com|onrender\.com|herokuapp\.com|wordpress\.com|blogspot\.com)$/i;
export const supportsDnsVerification = (domain: string) => !SHARED_HOSTS.test(domain);

type Get = (url: string) => Promise<{ response: Response; finalUrl: string; body: string }>;
const host = (url: string) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");

/** Returns null when the file proves ownership, otherwise a message telling the user what to fix. */
export async function checkVerificationFile(siteUrl: string, domain: string, token: string, get: Get) {
  const owner = domain.toLowerCase().replace(/^www\./, "");
  let address: string;
  try { address = new URL(`/${verificationFileName(token)}`, siteUrl).href; } catch { return "This website's address is not valid."; }
  if (host(address) !== owner) return "Verification must use this website's domain.";
  let file: Awaited<ReturnType<Get>>;
  try { file = await get(address); } catch { return `Could not open ${address}. Check that the website is online.`; }
  if (host(file.finalUrl) !== owner) return "The file address redirected to another domain.";
  if (!file.response.ok) return `The file was not found at ${address} (status ${file.response.status}). Upload it to the top folder of your website.`;
  if (file.body.replace(/^﻿/, "").trim() !== verificationFileContent(token)) return `The file at ${address} does not match. Upload the downloaded file without changing it.`;
  return null;
}
