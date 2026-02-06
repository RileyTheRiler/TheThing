## 2024-05-22 - HTML Integrity and UX Feedback
**Learning:** Duplicate IDs and loose text in HTML templates (likely from copy-paste errors) caused visual clutter and potential DOM selection issues. Users notice "broken" interfaces (like `placeholder="..."` text visible on screen).
**Action:** Always scan templates for duplicate IDs and malformed tags before applying new UX features. A clean DOM is prerequisite for good UX.

## 2024-05-22 - Async Feedback
**Learning:** Clicking a button that triggers a network request (like starting a game) without immediate visual feedback makes the app feel unresponsive.
**Action:** Always add an immediate "loading" or "disabled" state to buttons that trigger async actions, even if the action is fast.
