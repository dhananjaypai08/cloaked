// Replace this with the config from:
// https://console.firebase.google.com/project/cloaked-98efd/settings/general
// (Your apps > cloaked-web > Config)
//
// This is not a secret — it ships in every Firebase web app. App Check is what
// actually guards access, which is why it is committed deliberately.

export const firebaseConfig = {
  apiKey: "REPLACE_ME",
  authDomain: "cloaked-98efd.firebaseapp.com",
  projectId: "cloaked-98efd",
  storageBucket: "cloaked-98efd.firebasestorage.app",
  messagingSenderId: "REPLACE_ME",
  appId: "REPLACE_ME",
};

export const isConfigured = () => !Object.values(firebaseConfig).includes("REPLACE_ME");
