**Install**

1. Download `cloaked-extension-v0.1.0.zip` below and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. Onboarding opens. Grant site access, download the on-device model, and turn
   on reporting if you want to contribute to the shared list.

**Try it**

Open the demonstration page, which shows a harmless page to scanners and a
fake sign-in form to browsers:

https://cloaked-fixture.cloaked-hybridai.workers.dev/fixture/buildhybridai/?e=you@example.com

The password field locks before you can type, with the reasons listed. The
popup shows that the analysis ran on your device.

**Requires** desktop Chrome 138 or later. On-device analysis needs a machine
that can run Gemini Nano; otherwise Cloaked falls back to the cloud.
