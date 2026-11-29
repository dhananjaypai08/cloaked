// Host classification. Used before anything is scored, reported or broadcast.

// Two-part public suffixes we care about. Not the full PSL — that is 200 KB and
// this only needs to be right enough to group subdomains of a registrable domain.
const TWO_PART_SUFFIXES = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "net.uk",
  "co.in", "net.in", "org.in", "gov.in", "ac.in", "edu.in",
  "com.au", "net.au", "org.au", "edu.au", "gov.au",
  "co.jp", "or.jp", "ne.jp", "ac.jp", "go.jp",
  "com.br", "net.br", "org.br", "gov.br",
  "co.za", "org.za", "web.za",
  "com.sg", "com.my", "com.hk", "com.tw", "com.cn", "net.cn", "org.cn",
  "com.mx", "com.ar", "com.tr", "com.ua", "com.pl", "com.ru",
  "co.nz", "net.nz", "org.nz", "co.kr", "or.kr",
  "co.id", "or.id", "co.th", "in.th", "com.ph", "com.vn",
  "com.eg", "com.sa", "com.ng", "co.ke",
]);

const PRIVATE_TLDS = new Set(["local", "localhost", "test", "internal", "intranet", "lan", "home", "corp", "onion", "arpa"]);

const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isIpv4(host) {
  const m = IPV4_RE.exec(host);
  if (!m) return false;
  return m.slice(1).every((o) => Number(o) <= 255);
}

export function isIpv6(host) {
  return host.startsWith("[") || (host.includes(":") && !host.includes("."));
}

export function isIpHost(host) {
  return isIpv4(host) || isIpv6(host);
}

/**
 * Hosts that must never be scored, reported or broadcast.
 *
 * An intranet portal or a router admin page is a non-allowlisted host with a
 * password field. Without this gate it would reach T2, its host would be sent
 * up, the cloud fetch would fail (the docs say localhost and private networks
 * are unsupported), "the crawler saw nothing" would fire, and a private hostname
 * would land on a public threat list.
 */
export function isPrivateHost(host) {
  if (!host) return true;
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");

  if (h === "localhost" || h === "::1") return true;

  if (isIpv4(h)) {
    const [a, b] = h.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true;                          // multicast / reserved
    return false;
  }

  if (isIpv6(h)) {
    if (h.startsWith("fc") || h.startsWith("fd")) return true; // unique local
    if (h.startsWith("fe8") || h.startsWith("fe9") || h.startsWith("fea") || h.startsWith("feb")) return true;
    return false;
  }

  // Single-label hostname: an intranet machine name such as "payroll".
  if (!h.includes(".")) return true;

  const tld = h.split(".").pop();
  return PRIVATE_TLDS.has(tld);
}

/** Registrable domain, e.g. login.corp.example.co.uk -> example.co.uk */
export function registrableDomain(host) {
  if (!host) return "";
  const h = host.toLowerCase();
  if (isIpHost(h)) return h;
  const parts = h.split(".");
  if (parts.length <= 2) return h;
  const lastTwo = parts.slice(-2).join(".");
  if (TWO_PART_SUFFIXES.has(lastTwo) && parts.length >= 3) return parts.slice(-3).join(".");
  return lastTwo;
}

/** Subdomain depth beyond the registrable domain. */
export function subdomainDepth(host) {
  const reg = registrableDomain(host);
  if (!host || !reg || host === reg) return 0;
  return host.slice(0, host.length - reg.length - 1).split(".").filter(Boolean).length;
}

/** Punycode / IDN homograph candidate. */
export function isPunycode(host) {
  return /(^|\.)xn--/i.test(host || "");
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function schemeOf(url) {
  try {
    return new URL(url).protocol.replace(":", "");
  } catch {
    return "";
  }
}

/** True when two hosts belong to the same registrable domain. */
export function sameSite(a, b) {
  if (!a || !b) return false;
  return registrableDomain(a) === registrableDomain(b);
}
