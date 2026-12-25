---
name: restyle
description: |
  Restyle the site in this project: same content and structure, new look.
  Writes three complete HTML drafts (close, modern, bold) to click through and
  keeps the one the user picks. Use when the user says "restyle this", "neu
  stylen", or picks a draft with "take modern". Previews only; never edits the
  project's own files.
triggers:
  - "restyle"
  - "restyle this"
  - "restyle my website"
  - "neu stylen"
  - "three style drafts"
od:
  mode: prototype
  surface: web
  platform: desktop
  scenario: design
  category: creative-direction
  preview:
    type: html
    entry: restyle/close.html
  design_system:
    requires: false
  example_prompt: |
    Restyle this website.
---

# Restyle

The user is not a designer. They want to see finished options and click one.
Do not ask style questions first; the three drafts are the question.

First decide which of these the message is:

- **Restyle the whole site or page** ("restyle this"): follow "Write the drafts".
- **Pick a draft** ("take modern"): follow "Keep the picked draft".
- **One element only** ("restyle the button"): make that edit directly. No drafts.

## Write the drafts

1. **Read the existing site.** Find the main page: `index.html`, or the app's
   entry route and the components it renders (React, Vue, Svelte, templates).
   Note every section in order, all headings, copy, buttons, links, form
   fields, prices, contact details and images. If the project is empty but the
   message names a URL, open that page yourself and work from it. With neither,
   ask for the site in one sentence and stop.
2. **Treat that as fixed.** Every draft contains all of it, in full. Do not
   shorten or drop copy, buttons or form fields. The old look is not a
   constraint: ugly spacing, colors and layout are what the user wants gone.
   **Never add a fact.** This is a real business: an invented promise, price
   note, delivery time, number, review or service is a false claim made in the
   user's name. New headlines and section labels are fine when they only
   rephrase what the site already says. When a layout has room for a
   description the site does not have, leave it out and design the space.
3. **Write three standalone HTML files**, CSS inline in a `<style>` block:

   | File | Direction |
   |---|---|
   | `restyle/close.html` | Keeps the brand: same colors, logo and section order. Fixes type, spacing, hierarchy and contrast. |
   | `restyle/modern.html` | Contemporary and refined. New palette and type pairing, new layouts per section. |
   | `restyle/bold.html` | Expressive. One strong visual idea, large type, a layout nobody would call a template. |

   The three must be clearly different from each other at first glance: other
   fonts, other palette, other hero layout. Reference project images relative
   to `restyle/` (for example `../assets/hero.jpg`). Make each work at 375px.
4. **Do not touch any other file.** Never edit `index.html` or app code. In an
   imported repository those files are the user's real product.
5. **Finish** with one line per draft on what makes it different, then tell the
   user they can switch between the tabs above the preview and press "Use this
   one", or just write "take modern".

## Keep the picked draft

Run this with the picked variant (`close`, `modern` or `bold`):

```bash
"$OD_NODE_BIN" "$OD_BIN" restyle pick <variant> --project "$OD_PROJECT_ID"
```

It keeps the draft as `restyle.html` and deletes the other two. If the drafts
do not exist, say so and offer to create them. From then on, style changes the
user asks for go into `restyle.html` only.

If the user wants the look in their real code, port it from `restyle.html` into
the existing components as a separate step, and only when they ask for it.
