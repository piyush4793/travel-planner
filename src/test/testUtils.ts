import userEvent from "@testing-library/user-event";

import type { AppView } from "@/hooks/useHashView";

export function setHashRoute(view: AppView) {
  window.history.pushState(null, "", `#${view}`);
}

/**
 * userEvent instance with inter-keystroke delay disabled. The default delay
 * relies on `setTimeout` scheduling, which is unreliable on constrained CI
 * runners and can silently drop `type()` input — making dirty-state assertions
 * flaky. `delay: null` makes typing deterministic and timer-independent.
 */
export function setupUser() {
  return userEvent.setup({ delay: null });
}

