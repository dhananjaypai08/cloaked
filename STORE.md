# Publishing the extension

Two routes. Do the first now; start the second now too, because review takes
days.

## 1. GitHub Release (live in a minute)

Anyone can install from the zip with **Load unpacked**. This is what judges
will use before a store listing exists.

```bash
npm run build && (cd dist && zip -qr ../cloaked-extension-v0.1.0.zip .)
```

```bash
gh release create v0.1.0 cloaked-extension-v0.1.0.zip --title "Cloaked v0.1.0" --notes-file RELEASE.md
```

Install: download the zip, unzip it, `chrome://extensions`, turn on Developer
mode, **Load unpacked**, pick the unzipped folder.

## 2. Chrome Web Store (review takes days)

1. Register at https://chrome.google.com/webstore/devconsole with your own
   Google account. One-time fee of US$5.
2. **New item** and upload `cloaked-extension-v0.1.0.zip`.
3. Fill the listing with the text below.
4. Submit. Broad host permissions lengthen review, which is expected here.

### Listing

**Name:** Cloaked

**Summary (132 characters max):**
Catches phishing pages that show scanners a harmless page and show you the real one. Analysis runs on your device.

**Category:** Privacy & Security

**Description:**

Some phishing pages show security scanners a harmless page and show real
visitors a fake sign-in form. Because scanners never see the fake form, the
page never gets blocklisted.

Cloaked checks the page you are actually looking at. When a page asks for a
password, a one-time code, a recovery phrase or a card number, Cloaked locks
those fields and checks the page with Gemini Nano, on your device. If the
page looks like phishing, you see why, and you decide.

If you choose to share reports, a server independently checks the same
address. When it is shown something different from what you were shown, the
site is added to a shared list and other people are warned before the page
even loads.

- Analysis runs on your device. Screenshots and page content never leave it.
- Nothing you type is read or sent.
- Reporting is off unless you turn it on.
- Trusted sites such as your bank are never checked or reported.
- Private and internal sites are never checked or reported.

**Single purpose:**
Warn the user before they enter credentials or other sensitive information
into a phishing page.

**Privacy policy URL:**
https://cloaked-98efd.web.app/privacy.html

### Permission justifications

| Permission | Justification |
|---|---|
| Host access (`<all_urls>`, optional) | Requested during onboarding. Needed to detect a credential prompt on any site and lock it before the user types. |
| `scripting` | Run the detection script that finds credential fields. |
| `tabs` | Capture the visible tab for on-device analysis and show the verdict for the current tab. |
| `storage` | Keep the trusted-site list, the threat list and user settings on the device. |
| `alarms` | Refresh the threat list every 30 minutes. |
| `offscreen` | Run on-device model inference, which needs a document that a service worker cannot provide. |
| `webNavigation` | Block known phishing sites before the page loads. |
| `declarativeNetRequestWithHostAccess` | Redirect known phishing sites to a warning page before any content loads. |

**Remote code:** No. All code is bundled in the package.

**Data use disclosures:** Website content is processed on the device only.
If the user enables reporting, the host name and path of a flagged page are
sent. No personal information, browsing history or typed input is collected.

### Before a store release

The current build authenticates to Firebase with an App Check **debug
token**, which the hackathon accepts but which is visible to anyone who
unpacks the extension. For a public store listing, replace it with a custom
App Check provider backed by a server, then revoke the debug token in
**Firebase console, App Check, Apps, Manage debug tokens**.
