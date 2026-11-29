# Demo

## The story in one line

Your browser catches a phishing page that hides from scanners, reports it, a
server confirms it, and the next person is protected before the page even
loads.

## What you need

- **Chrome**, with the Cloaked extension loaded.
- **A second Chrome profile** (a second "person" on the same computer), also
  with the extension loaded. This stands in for everyone else.
- The console open in a tab: https://cloaked-98efd.web.app

The test phishing address, used throughout:

```
https://cloaked-fixture.cloaked-hybridai.workers.dev/fixture/buildhybridai/?e=you@example.com
```

## The simple steps

**1. Show the trick (console, 20s).**
Open the console and scroll to **See it for yourself**. Two pictures, same web
address: a sign-in form on the left (what you get), a boring property listing
on the right (what a scanner gets). The scanner sees nothing worth reporting,
so the page never gets onto a blocklist.

**2. Your browser catches it (profile A, 30s).**
In your normal Chrome, open the test address. The password field **locks**
before you can type, and a panel lists why: free hosting often used for
phishing, right-click disabled, your email pre-filled from the link.

**3. It was judged on your device (profile A, 20s).**
Click the Cloaked icon. The popup shows an **on-device** badge: Gemini Nano
judged the page locally, the screenshot never left your machine. It also says
the page was **reported**, so other people can be warned.

**4. A server confirms it, on its own (console, 30s).**
Go to the console's **Check a link** box, paste the test address, press Check.
The server fetches the same address the way a scanner would and shows you the
page it got: the property listing, with **no sign-in form**. Your browser saw
a sign-in form at the same address. That difference is the proof.

Scroll to **Threat list**: the site now appears under "Confirmed by Cloaked",
with the reason written out.

**5. The next person is protected (profile B, 30s).**
Switch to the second Chrome profile, which has never seen this page. Open the
same address. It is **blocked before it loads**, and the reason says the
server confirmed it. The second browser learned from the first one's report.

**6. It still works offline (profile B, 15s).**
Turn off Wi-Fi and reload. Still blocked. The threat list and the model are
both on the device.

**7. It does not cry wolf (profile B, 15s).**
Open a real sign-in page, like github.com/login. Nothing happens. Trusted
sites are never checked, locked or reported.

## How the "learning" works, in plain terms

- One person's browser finds a phishing page and **reports just the address**,
  never the page or anything typed.
- A **server checks it independently** and, if it is really cloaking, adds it
  to a shared list.
- Every browser **syncs that list** and blocks the address before it loads.
- So the system gets smarter from real sightings, and that knowledge reaches
  everyone, while the judging of each page still happens privately on each
  person's own device.

## Making the second profile

1. Click your profile picture, top right of Chrome, then **Add**.
2. Choose **Continue without an account**, name it `Demo B`, click **Done**.
3. In the new window: `chrome://extensions`, turn on **Developer mode**, click
   **Load unpacked**, and choose the `dist` folder.
4. On the setup page, click **Allow site access** and **Download model**.

## If something does not happen on camera

| Problem | Fix |
|---|---|
| Nothing locks | Site access not granted. Open the setup page again, then reload the tab |
| Popup says "not reported" | Tick Reporting in the popup, then reload the test page |
| Site not on the board yet | Wait up to a minute; the first report after a quiet spell is slower |
| Profile B not blocked | Reload the page in B once the site is on the board |

## For recording

- Keep it under 3 minutes. Only the first 3 minutes are judged.
- No real company on screen, except the real sign-in page at the very end.
- English, or English subtitles.
