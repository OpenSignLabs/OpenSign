import { useSyncExternalStore } from "react";

const lockedEmails = new Set();
const listeners = new Set();
const emailKey = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function recordOtpLockout(email, error) {
  const message = error?.error || error?.message;
  if (error?.code !== 429 || typeof message !== "string") return false;
  // Parse Cloud errors only carry a code and message over the API.
  const seconds = Number(message.match(/ in (\d+) seconds?\.$/)?.[1]);
  if (!seconds) return false;

  const key = emailKey(email);
  if (key && !lockedEmails.has(key)) {
    lockedEmails.add(key);
    setTimeout(() => {
      lockedEmails.delete(key);
      notify();
    }, seconds * 1000);
    notify();
  }
  return true;
}

export default function useOtpLockout(email) {
  return useSyncExternalStore(subscribe, () =>
    lockedEmails.has(emailKey(email))
  );
}
