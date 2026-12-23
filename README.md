# Starling site

The Starling site: one page, plain HTML and CSS and one script. No build step, no
dependencies, no framework.

## files

- `index.html`: the page
- `assets/css/style.css`: every rule, including the two font faces
- `assets/js/main.js`: the sky, the bird, the scroll motion, the reveals, the counters
- `assets/fonts/`: Inter Variable and Martian Mono, latin subsets, SIL OFL, with their
  licences beside them
- `assets/images/og.png`: the 1200x630 social card, drawn by `og.html`
- `404.html`: not found; self-contained, it carries its own styles

## notes

Every path is relative, so the folder works at a domain root, in a subfolder, or
opened straight from disk. Nothing outside this folder is referenced.

The mods link points at `mods/` beside the page, so it expects the mods site at
`/mods`.

The meta tags carry no `og:image` or `og:url`: a scraper only accepts an absolute
URL, and that URL belongs to whichever host serves the site.

Minecraft is a trademark of Mojang Synergies AB. Minecraft code and assets belong
to Mojang and Microsoft. This is an unofficial build.
