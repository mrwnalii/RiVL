@AGENTS.md

# RiVL Product Design & UX Standards

These standards apply to every screen, component, interaction, and flow built or changed in RiVL. Treat them as product requirements, not optional decoration. Audit the existing implementation before changing it; preserve working functionality, data, navigation, and the established brand identity.

## Non-negotiable guardrails

- **Palette:** `#0A1230` (bg), `#FFB36B` (accent), `#FFD7A3` (warm sand), `#EAF0FF` (frost text). Flat colours only; no gradients or glows.
- **Contrast:** `#0A1230` text on `#FFB36B`/`#FFD7A3` buttons; minimum 4.5:1 contrast everywhere.
- **Sizing:** Minimum `44 × 44px` touch targets; 16px for body text and inputs; 12px minimum for labels and secondary details.
- **Viewport:** Use `100dvh` (never `100vh`) and respect `env(safe-area-inset-*)` on fixed bars.
- **Icons:** Lucide icons only; never use emojis as UI icons.

## 1. Product and usability principles

Apply these principles deliberately:

- **Jakob's Law:** Follow familiar platform conventions and interaction patterns. Do not reinvent standard navigation, controls, or gestures without a strong reason.
- **Hick's Law:** Reduce decision complexity. Give each screen one clear primary action and group secondary choices.
- **60–30–10 colour balance:** Use the main brand colour for the majority of the interface, a secondary colour for supporting surfaces, and the accent sparingly.
- **Von Restorff effect:** Reserve the accent colour primarily for the most important action or information. Avoid competing calls to action.
- **Aesthetic-usability effect:** Maintain precise alignment, consistent spacing, typography, proportions, and component styling.
- **Peak-end rule:** Make meaningful task completion feel satisfying, with restrained feedback appropriate to the importance of the achievement.
- **Zeigarnik effect:** Show meaningful progress and unfinished steps so users understand how close they are to completion.

## 2. RiVL visual identity

Use the established RiVL palette:
- Midnight Navy: `#0A1230`
- Amber Accent: `#FFB36B`
- Warm Sand: `#FFD7A3`
- Soft Frost: `#EAF0FF`
- Also keep the existing light theme, error red, success green and category colours. Keep their meaning; adjust shades only to meet contrast.

Visual rules:
- Use flat, solid colours. Remove gradients, glow effects, and decorative luminous shadows.
- Establish surface elevation on `#0A1230` using subtle tonal step-ups or hairline borders (`rgba(234, 240, 255, 0.12)`) rather than black drop shadows.
- Use one consistent icon family throughout the web app (Lucide is the default). Never substitute emojis for interface icons or mix unrelated icon families.
- Remove decorative or meaningless badges such as NEW, HOT, and LIVE. Keep only badges that communicate real status, progress, or achievement.
- Avoid cards nested inside cards unless the hierarchy genuinely requires them. Prefer spacing, dividers, and restrained surface contrast.
- Group related content closely and increase spacing between unrelated groups.
- Keep corner geometry consistent. For nested surfaces, derive the inner radius from the outer radius minus the inset/padding.
- Use consistent typography, spacing tokens, component dimensions, and visual states.
- Keep dates and secondary metadata visually muted. Keep prices, instructions, and essential content legible and prominent.
- Maintain text contrast of at least 4.5:1 against its background for normal text.
- Use `#0A1230` (Midnight Navy) text and icons on `#FFB36B` (Amber Accent) and `#FFD7A3` (Warm Sand) surfaces; never use light text on warm accent buttons.
- 16px for body text and inputs; 12px minimum for labels and secondary details.
- Interactive targets must be at least 44 × 44 CSS pixels on the web.
- Make buttons visually recognizable as buttons; do not use tiny text links for important actions.
- Keep the primary button's colour, shape, size, and style consistent across screens.
- Use the accent colour sparingly so the primary action remains visually distinct.
- Prevent text overflow and horizontal page scroll: apply `min-w-0` to flex/grid children and handle long user-generated strings with `text-overflow: ellipsis`, line clamping, or `overflow-wrap: break-word`.

## 3. Information architecture and cognitive load

- Put the main feature one tap from the home screen; do not bury it in a menu.
- Put the most important items first or last, according to the task and scan pattern.
- Use smart defaults and sensible automation. The app should handle complexity instead of making users do busywork.
- Group related settings in one clearly labelled container.
- Keep labels close to their own fields; use more spacing between fields and still more between groups.
- Do not present menus or ungrouped lists with more than about seven choices. Group, categorize, or progressively disclose longer sets.
- Use plain, specific copy that describes what the app does. Avoid generic marketing language such as “Unlock your full potential.”
- Prefer direct labels such as “Complete today's habits,” “Start a workout,” “Join a challenge,” and “View your progress.”
- Show, rather than explain, discoverable interactions where appropriate (for example, a row that visibly reveals its actions). Do not rely on hidden gestures as the only way to access an essential action.
- Keep account creation and notification permission requests contextual. Let people experience value before asking.
- Multi-step flows must show progress and how close the user is to finishing.
- Empty states must explain the next useful action and provide one clear primary button. Distinguish empty content from errors and loading failures.

## 4. Interaction feedback and motion

- Every button must acknowledge a tap within 100ms with a pressed/scale state, state change, or loading feedback.
- Buttons must visibly shrink, disable, or enter a loading state after activation to prevent accidental repeated submissions.
- For actions that take longer than 400ms, show progress immediately. Never leave users wondering whether the app is working.
- Progress messaging must describe real work or actual fixed workflow steps. Never invent counts, steps, or activity to make waiting seem faster.
- Use skeleton placeholders that match the expected content layout instead of blank screens with a spinner when the page structure is known.
- Use optimistic updates for actions such as like, save, and complete when appropriate: update the interface immediately, then roll back cleanly if the server rejects the action and explain the specific failure.
- Validate each form field when the user finishes it, not only after submission. Show the exact problem directly below the relevant field and explain how to fix it. Avoid vague messages such as “invalid input” or “something went wrong.”
- Accept natural input formatting (including spaces, dashes, and common date/phone formats) and normalize it for storage or display without fighting the user's typing.
- For long operations, replace generic indefinite spinners with truthful, contextual progress states. Keep the user informed without fabricating progress.
- Use purposeful animations only for meaningful state changes or user interactions. Remove infinite decorative loops, floating, pulsing, and unnecessary motion.
- Keep ordinary transitions subtle and fast. Numeric transitions should generally remain under 500ms and respect reduced-motion preferences.
- Respect `prefers-reduced-motion`. Provide a functional, calm alternative to motion-heavy feedback.
- Use haptics only for meaningful events on supported native platforms; never for ordinary taps, scrolling, or typing.
- Keep animation localized to the component that changed. Do not move unrelated screen content.

## 5. State changes and recovery

- Show clear success feedback when a meaningful action completes.
- Use quiet confirmation for routine actions and reserve larger celebrations (such as a short confetti burst) for rare milestones or first-time achievements.
- After deletion, provide a temporary Undo action whenever the operation can safely be reversed.
- Show field-specific errors beside the affected field.
- Distinguish loading, empty, success, and error states. Never show a misleading empty state when data failed to load.
- Prevent duplicate submissions, duplicate list items, and conflicting rapid interactions.
- Preserve user input and scroll position when appropriate after errors, navigation, or returning to a list.

## 6. Mobile-first and platform-native behavior

- Design mobile interactions for touch and thumb reach; hover must never be required for essential functionality.
- Replace hover-only actions with visible controls, press-and-hold, or contextual menus.
- Use native-feeling bottom sheets for temporary contextual tasks where appropriate. Use full-screen views for complex mobile side panels or workflows.
- Keep the platform's native swipe-to-go-back gesture working. Avoid conflicts with carousels, row swipes, and custom drawers.
- Use pull-to-refresh when refreshing is a meaningful list operation; do not add refresh gestures to screens that cannot refresh.
- Prefer native date/time/selection pickers and appropriate input keyboard types.
- Keep the focused field visible when the keyboard opens. Scroll it into view and keep the primary Continue/Submit action accessible above the keyboard.
- On horizontally scrollable content, consider showing part of the next card to communicate that more content is available. Do not clip content when it harms comprehension or accessibility.
- Use swipe actions for suitable row operations, but always provide an accessible alternative for essential actions and protect destructive actions against accidental activation.
- Use infinite scrolling for suitable feeds and discovery lists, with duplicate-request protection, loading/error handling, and preserved scroll position. Do not replace pagination when explicit page navigation is useful.
- Make controls accessible by keyboard and assistive technology, with clear labels and focus states.

## 7. Specific interaction patterns

Use these only where they fit the task; do not force every pattern into every screen.
• Icon feedback: A heart fills, a bookmark selects, and a copy icon briefly becomes a check. Use a quick icon-level bounce/state transition; do not move the rest of the screen.
• Add-to-destination: When an item is saved or added elsewhere, a small visual representation may travel to its destination, followed by a restrained destination-tab acknowledgement. Keep the whole effect under one second.
• Card navigation: Prefer a shared-element/zoom transition when opening a card into its detail view and reverse it on back navigation, where supported.
• Haptics: Use light feedback for refresh start, selection ticks for switches, and success feedback for completed check-ins, only where supported and appropriate.
• Plus-to-close: A plus that opens a menu may rotate 45 degrees into an X and act as the same close control.
• Floating labels: When a field is focused or populated, move the existing hint into a smaller floating label; preserve the wording and ensure the label remains visible.
• Quantity controls: A plus may expand into a minus/count/plus stepper and collapse back to plus at zero, when quantity is meaningful.
• Sheets: A sheet may subtly scale the page behind it to establish layering, but avoid excessive blur, glow, or motion.
• Share controls: A Share button may expand in place to show supported destinations and return to its compact state after selection or dismissal.
• Numeric values: Animate meaningful changing digits rather than abruptly swapping text. Prefer native numeric transitions where available; on the web use a lightweight approach, tabular numerals, and reduced-motion support.
• Header on scroll: A large header may compact into a full top bar as scrolling begins, without abrupt layout jumps or loss of context.
• Loading: Use skeletons for known layouts and truthful progress descriptions for longer operations.

## 8. Implementation rules for the web app

• RiVL is a web app: use web-native APIs and accessible HTML/CSS/JavaScript patterns rather than copying SwiftUI APIs literally.
• Use 100dvh (dynamic viewport height) instead of 100vh for full-screen layouts so mobile browser toolbars do not clip bottom controls.
• Apply env(safe-area-inset-top) and env(safe-area-inset-bottom) padding to fixed headers, bottom navigation bars, and bottom sheets to clear device notches and home indicators.
• Lock background page scrolling (overflow: hidden and overscroll-behavior: contain) whenever a modal or bottom sheet is open.
• Follow a strict z-index layering scale (base 0, sticky headers 10, dropdowns 20, sheets/modals 30, toasts/undo banners 40) instead of arbitrary high values like 9999.
• Prefer semantic HTML controls and native browser behavior. Use the View Transitions API when supported, with a graceful fallback.
• Use CSS transitions for localized press and state feedback. Avoid heavy animation dependencies unless they provide clear value.
• Use prefers-reduced-motion for motion preferences.
• Use font-variant-numeric: tabular-nums for counters and changing numeric values where alignment benefits.
• Use inputmode, appropriate type values, and input autocomplete attributes to provide suitable keyboards and autofill.
• Use progressive enhancement and test unsupported-browser fallbacks.
• Do not claim a native haptic effect on the web unless the target browser/device supports it; vibration APIs are optional and must not be required for task completion.

## 9. Design and implementation workflow

Before changing a screen:
1. Inspect the existing screen, shared components, tokens, and interaction flows.
2. Identify the user's primary task and the screen's primary action.
3. Check consistency with these standards and the existing RiVL brand.
4. Reuse or improve shared components before creating one-off implementations.
5. Preserve existing functionality, data, navigation, and established behavior unless a change is explicitly required.
After changing a screen:
1. Test mobile and desktop layouts.
2. Test touch targets, keyboard states, focus states, and accessible labels.
3. Test loading, empty, success, error, and offline/failure states.
4. Test rapid repeated taps, interrupted animations, and failed optimistic updates.
5. Test native back navigation and gesture conflicts.
6. Verify contrast, typography sizes, spacing, and reduced-motion behavior.
7. Confirm that the screen remains understandable without animation.

## 10. Decision rule

These standards are defaults, not excuses for rigid or inappropriate UI. Choose the simplest familiar interaction that best supports the user's task. Do not add an animation, card, badge, gesture, confirmation, permission prompt, or extra step unless it improves clarity, feedback, accessibility, or task completion.