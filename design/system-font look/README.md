# Firebird Hub: the system-font look (saved 2026-12-11)

Until App commit 211d0cd the iPhone app couldn't find its bundled fonts, so iOS drew the whole app in its own fonts. Abir asked to keep that look on file in case it is wanted again. The screenshot in this folder shows it on the iPhone 18 Pro simulator.

What it was:
- Headings, buttons, tab labels (`--font-display`): iOS's default sans-serif, Helvetica, bold, wide (not condensed). "Arial Narrow" in the stack isn't on iPhones, so it fell through to `sans-serif`.
- Body text (`--font-body`): San Francisco, the iPhone system font (`system-ui` / `-apple-system`).

To bring it back, change the two variables at the top of `FirebirdHub/styles.css` (that changes the website copy of the app too), or only for the iPhone app add this at the end of `ios-app/native/fonts/fonts.css`:

```css
:root{
  --font-display: Helvetica, "Helvetica Neue", Arial, sans-serif;
  --font-body: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
}
```

Then rebuild (`ios-app/sim.sh`). Long headings wrap to more lines in this look (the hero name, "Next up" and the section titles), so check Home, Sports and the Felipe panel after switching.

The current look (since 211d0cd, the same as the web app): Barlow Condensed 600/700 for headings and Atkinson Hyperlegible 400/700 for body text, both bundled in `ios-app/native/fonts/`.
