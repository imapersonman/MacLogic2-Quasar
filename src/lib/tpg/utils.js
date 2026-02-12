/* eslint-disable @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unused-vars */
// TPG Utilities
// Debug logging - disabled by default for production use

let debugEnabled = false;

export function setDebug(enabled) {
  debugEnabled = enabled;
}

export function log(msg, level) {
  if (debugEnabled) {
    console.log(msg);
  }
}

// Make log available globally for TPG modules
if (typeof window !== 'undefined') {
  window.log = log;
} else if (typeof globalThis !== 'undefined') {
  globalThis.log = log;
}
