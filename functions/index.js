import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

initializeApp();
setGlobalOptions({ region: "us-central1", maxInstances: 10 });

export { fixture } from "./fixture.js";
export { adjudicate } from "./adjudicate.js";
export { scanview } from "./scanview.js";
