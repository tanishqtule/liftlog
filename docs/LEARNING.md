# Learning notes: liftlog

## Read in this order
1. `lift.js`: `e1rm`, `history`, `bestOf`, `records`, then `suggest` (draw its decision tree on paper).
2. `isoWeek`: why Thursday decides which year a week belongs to.
3. `weightTrend` and `weeklyRate`: the lag bug and its fix.
4. `app.js`: the draft session saved on every keystroke; tabs; the canvas chart.
5. `sw.js` and `manifest.webmanifest`: what makes it installable and offline.

## Concepts to be able to explain
- [ ] Double progression and deloads
- [ ] Why Epley is only used up to 12 reps
- [ ] Moving averages, and why a trailing average lags
- [ ] ISO 8601 week numbers
- [ ] Progressive Web App: manifest, service worker, "network first, cache fallback"
- [ ] Why re-rendering a list breaks references to old DOM elements (the add-set focus bug)
- [ ] 44px minimum touch targets on phones
- [ ] Security: what the Content-Security-Policy in `index.html` blocks, why bar widths are set with `el.style.width` instead of `style=""`, and why imported data is rebuilt field by field (see SECURITY.md)

## My notes
_(write here as you go)_
