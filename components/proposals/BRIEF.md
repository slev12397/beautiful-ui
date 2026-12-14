# Proposals brief

These files are proposed additions to Beautiful UI, shown at `/proposals`. Each one takes an
idea from the Adapt UI Lab (`~/Documents/adapt`) and rebuilds it in Beautiful UI's own
design system. Take the idea, not the look.

## Rules

- **Beautiful UI's look only.** Use the tokens in `app/globals.css` through their Tailwind names:
  - Colors: `bg-surface`, `bg-canvas`, `bg-inset`, `bg-field`, `bg-hover`, `text-ink` / `text-ink-2` / `text-ink-3`, `border-line` / `border-line-strong`, `accent` / `accent-ink` / `accent-tint`, `green` / `orange` / `red` and their `-tint` versions, `tooltip-*`.
  - Shadows: `shadow-card`, `shadow-btn`, `shadow-hairline`, `shadow-raised`, `shadow-overlay`.
  - Radii: `rounded-window`, `rounded-card`, `rounded-control`, `rounded-chip`, `rounded-full`.
  - Do not copy Adapt's colors, radii, fonts (no Google Sans), glows, grain or Hugeicons.
- **Match the gallery's visual language.** Before writing, read the closest existing primitive in `components/primitives/` and the atoms in `components/atoms/`:
  - Text is 11.5–13px in Inter, with `font-mono` and `tabular-nums` for numbers.
  - Easing is `cubic-bezier(0.23,1,0.32,1)` with durations of 150–300ms. Exits are faster than entrances.
  - Highlights are single and glide (see `GlideMenu`).
- **Works in light and dark.** Use tokens only, no raw colors. A one-off `color-mix` on a token is fine.
- **No new npm packages.** Draw icons as inline SVG with `stroke="currentColor"`, a stroke width of about 1.8–2 and round caps. You may import from `components/atoms/*` (Button, Shimmer, StreamText and so on), but don't edit them.
- **Self-contained file.** Default export `function Name({ variant }: { variant?: string })`.
  - Start the file with a header comment in Beautiful UI's style: what it is, plus a short storyboard of timings.
  - If you need keyframes or CSS that `globals.css` doesn't have, put them in a `<style>` element in the component, with class names prefixed `p-<file-id>-`.
  - Don't edit `globals.css` or any other shared file.
- **Demo behaviour.** Like the gallery demos, it runs on its own on a loop with sample data. Any pointer or keyboard interaction hands control to the user, and everything is directly usable.
  - It must fit the card's content width (max 480px).
  - Use the gallery's ice-cream company world for sample data (flavors, scoop shops, pistachio, freezers). Real tools (Slack, Notion, GitHub, Linear, Stripe) can appear as simple inline marks.
- **Reduced motion.** Under `prefers-reduced-motion`, drop movement but keep fades.
- **Accessibility.** Use real buttons, labels, `aria-expanded` / `aria-live` where relevant, visible focus (`focus-visible:` ring using `accent`), and Enter/Escape where it makes sense.
- **Writing.** Sentence case, buttons start with a verb, no "successfully", "oops" or exclamation marks.

## Check your work

- `npx tsc --noEmit -p .` must show no errors in your files.
- `npx eslint <your files>` must pass.
- `curl -s -o /dev/null -w "%{http_code}" http://localhost:3200/proposals` must return 200.
- The dev server is already running on port 3200 and its log is at `/tmp/bui-3200.log`. Don't start another one.
