## 2024-03-24 - [Fixing Duplicate Interactive Elements]
**Learning:** Legacy template edits can lead to duplicate interactive elements (buttons, inputs) with conflicting ARIA labels, creating severe confusion for screen reader users who hear multiple announcements for a single visible action.
**Action:** Always verify template rendering for duplication, especially in modal headers and main menu blocks where copy-paste errors are common.
## 2024-05-22 - [Terminal UI Onboarding]
**Learning:** In a terminal-based interface with complex commands, "Unknown command" on the first screen is a high-friction barrier. Users expect immediate guidance.
**Action:** Always provide a "Situation Report" or "Quick Start" hint on the initial boot screen for CLI apps, listing at least one valid command (like 'HELP').
## 2024-05-23 - Smart Legends for ASCII Maps
**Learning:** In ASCII interfaces where symbols are reused (like '*'), users struggle to identify specific objects without tedious "look" commands.
**Action:** Implement context-aware legends that dynamically list the specific names of visible entities (e.g., `[*=Shotgun, Key]`) based on the viewport, rather than a static key.
## 2024-05-24 - Context for Disabled States
**Learning:** Disabled buttons in narrative interfaces can feel broken if unexplained.
**Action:** Always add a `title` attribute or tooltip to disabled UI elements explaining the in-world reason (e.g., "Encrypted. Clearance Level 4 required") to turn a frustration into a flavor moment.
## 2024-05-24 - Accessibility of Interactive Elements
**Learning:** Icon-only buttons (like 'X' for close) are invisible to screen readers without explicit labels, and standard `disabled` attributes can be confusing without explanation.
**Action:** Always include `aria-label` for icon-only buttons and provide `title` tooltips for disabled actions to explain the "why" (e.g., "Clearance Level 4 required").
## 2024-05-24 - Accessible Icon Buttons
**Learning:** Icon-only buttons (like ✕, ▲) rely on visual context that is lost to screen readers. Relying on `title` attributes alone is insufficient for accessibility.
**Action:** Always pair icon-only buttons with explicit `aria-label` attributes describing the action (e.g., "Close Modal", "Go North").
# Palette Journal

_No critical UX or accessibility learnings recorded yet._

## 2024-05-24 - [Disabled Button Tooltips]
**Learning:** Standard HTML `title` tooltips often fail to appear on `disabled` buttons because these elements suppress pointer events in many browsers.
**Action:** Wrap disabled buttons in a container to hold the tooltip, or use `aria-disabled="true"` with CSS styling instead of the `disabled` attribute for more robust accessibility.
## 2024-05-24 - [Semantic Input Labels]
**Learning:** In CLI-style web interfaces, input fields often lack visual labels to maintain the aesthetic, which critically harms accessibility for screen reader users who cannot see the "CMD>" prompt.
**Action:** Always include an `aria-label` or visually hidden `<label>` for command line inputs in web interfaces, even if the visual design implies the function.
## 2024-05-24 - [Accessible Icon-Only Buttons in Retro UI]
**Learning:** Retro interfaces often rely on character glyphs (✕, ▲, ►) as icons. While stylistically consistent, these are invisible or confusing to screen readers without explicit labels.
**Action:** When using text characters as icons, always wrap them in an accessible container or attach an `aria-label` to the interactive element to describe the action, not the glyph.
## 2024-05-24 - [Redundant Modal Actions]
**Learning:** Legacy codebases often accumulate copy-paste errors in modal templates, resulting in multiple "Close" buttons that clutter the DOM and confuse screen reader navigation.
**Action:** When auditing modals, specifically check for and consolidate redundant close actions into a single, clearly labeled interactive element.

## 2024-05-22 - [HTML Cleanup & Duplicate Removal]
**Learning:** Legacy merge conflicts in HTML templates can result in duplicate interactive elements (buttons, modals) that might not break the build but severely degrade UX and accessibility (duplicate IDs, redundant tab stops).
**Action:** When cleaning up templates, specifically look for duplicate blocks of code that look like copy-paste errors, as they often bypass standard linters if the syntax itself is valid. Visual verification or counting element instances is crucial.

## 2024-05-25 - [Accessible Disabled Buttons with Tooltips]
**Learning:** Native `disabled` attribute on buttons suppresses pointer events in many browsers, preventing `title` tooltips from appearing. This leaves users wondering *why* an action is unavailable.
**Action:** Use `aria-disabled="true"` and `tabindex="0"` instead of `disabled` for buttons that need explanatory tooltips. Style them with CSS (e.g., `opacity: 0.3; cursor: not-allowed`) and ensure click handlers respect the state or are absent.

## 2024-05-25 - [Cleaning Legacy Duplicate Elements]
**Learning:** Copy-paste errors in HTML templates often lead to duplicate IDs and interactive elements (like close buttons or menu items) that linters might miss but which confuse screen readers and clutter the DOM.
**Action:** When refactoring templates, explicitly grep for duplicate IDs and common button labels to catch these legacy artifacts.
