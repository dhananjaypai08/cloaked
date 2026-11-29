// A self-contained copy of the host rules the extension uses. The functions
// directory is deployed on its own, so it cannot import from extension/.
// Kept deliberately small; extension/src/shared/hosts.js is the reference.

const TWO_PART = new Set([
  "co.uk","org.uk","ac.uk","gov.uk","co.in","net.in","org.in","com.au","net.au",
  "co.jp","com.br","co.za","com.sg","com.my","com.hk","com.tw","com.cn",
  "com.mx","com.tr","co.nz","co.kr","co.id","co.th","com.ph","com.vn",
]);
const PRIVATE_TLDS = new Set(["local","localhost","test","internal","intranet","lan","home","corp","onion","arpa"]);
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isIpv4(h) {
  const m = IPV4.exec(h);
  return !!m && m.slice(1).every((o) => Number(o) <= 255);
}

export function isPrivateHost(host) {
  if (!host) return true;
  const h = String(host).toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "::1") return true;
  if (isIpv4(h)) {
    const [a, b] = h.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (h.includes(":")) return true;          // bare IPv6: refuse outright
  if (!h.includes(".")) return true;         // single-label intranet name
  return PRIVATE_TLDS.has(h.split(".").pop());
}

export function registrableDomain(host) {
  const h = String(host || "").toLowerCase();
  if (!h || isIpv4(h)) return h;
  const parts = h.split(".");
  if (parts.length <= 2) return h;
  const lastTwo = parts.slice(-2).join(".");
  if (TWO_PART.has(lastTwo) && parts.length >= 3) return parts.slice(-3).join(".");
  return lastTwo;
}

export function sameSite(a, b) {
  return !!a && !!b && registrableDomain(a) === registrableDomain(b);
}
