# Adding an episode (for example Episode 3, Matthew 3)

Every study page is the same `study.js` reading one data file. A new episode needs four things, and the hub, the "Next up" card and the previous/next links pick it up by themselves.

Paths below are relative to `bible/` unless they start at the repo root.

| Step | File | What to do |
|---|---|---|
| 1 | `data/matthew-3.json` | The episode's content (see "Making the data file" below). |
| 2 | `matthew-3/index.html` | Copy `_template/index.html`, then replace `matthew-N` with `matthew-3`, and `Matthew N`/`TITLE` in the title and description. |
| 3 | `assets/Matthew-Ep03-<Name>.pdf` | The full-color PDF for Goodnotes. Put the finished PDF in `bible/assets/`. Images go in `assets/` too. |
| 4 | `data/episodes.json` | On the Episode 3 entry, set `"page": "matthew-3/"` and `"pdf": "assets/Matthew-Ep03-<Name>.pdf"`. |

This published repo contains the site files only. After the four files are in place, verify the episode with the integrity check below before publishing.

## Verify before publishing

From the repository root (no `npm install` needed):

```sh
node tools/check.js
```

The check parses every JSON file, confirms referenced images and PDFs exist, crawls HTML pages for broken internal links, stylesheets, scripts, favicons and images, and confirms each published Matthew, Romans and Hebrews episode has a matching hub/list entry, HTML page, JSON file and PDF. Hub counts come from those episode lists (`hub.js` reports how many study pages are ready), so a missing page, PDF or list entry fails the check.

GitHub Actions runs the same command on pull requests targeting `main` and again before deploying `main` to GitHub Pages. A non-zero exit means something is broken; fix the reported file-by-file errors and rerun until it prints `Errors: 0`.

## Making the data file

Start from a previous episode's JSON (for example `data/matthew-2.json`) or write the fields by hand. Keep the same keys the study page already reads: `VIDEO`, `SUMMARY`, `QUOTES`, `PASSAGES`, `LSB_QUOTES`, `PEOPLE`, `TERMS`, `WORDS`, `BACKGROUND`, `DEBATES`, `TIMELINE`, `XREFS`, `QUESTIONS`, `APPLICATION_*`, `MAP`, `PLACES`, `CAREFUL`, `NOTES`, plus any episode-specific arrays the page uses (`FULFIL`, `ECHOES`, `VOICES`, `TESTS`, and so on).

Then fill in `id`, `kicker`, `heroBefore`, `heroEm`, `hand`, `handColor`, `nav`, `sections` (headings, tags, subtitles, notes, quote indexes), `method` or `listen`, `foot`, `figures` and `mapDecor` (labels and routes). Image `src` values are relative to the episode folder, for example `../assets/joseph.jpg`. Never invent quotes or sources.

### Sections

`nav` is an ordered list of `[sectionId, label]`. Built-in ids: `summary`, `passages`, `tree`, `fulfil`, `exodus`, `people`, `map`, `terms`, `words`, `background`, `timeline`, `xrefs`, `questions`, `apply`, `export`. A "Look it up in Logos" section is added before `export` when the episode has a `factbook` list. Section numbers are counted automatically.

For an episode-specific section (for example `baptism`), add it to `nav` and give `sections.baptism` any of:

```json
{ "tags": ["v"], "h": "Heading", "sub": "Subtitle",
  "list": ["bullet", "bullet"],
  "cards": [{ "h": "Title", "p": "Text", "tag": "b", "ref": "Matthew 3:13-17", "book": "Matthew", "ch": 3, "fb": ["Jesus"] }],
  "quote": 2 }
```

### LSB links

Any reference label like `Matthew 3:13-17`, `Isaiah 40:3; Malachi 3:1` or `Psalm 2:7` opens those exact verses on read.lsbible.org. Labels that are not references fall back to `book` + `ch`. Write other books' refs in full; a bare `c:v` is read as the page's own book.

### Logos Factbook links

Only ids in `data/factbook.json` are used. They were looked up in Logos; **never guess one**. To add a person or place, look it up in the Logos Factbook first, then add `"Key": {"label": "...", "id": "%23Name.1"}` (`%23` = person/thing, `%40` or `%25` = place/topic, `%24` = thing). When the verified value is not a `bk.` id (for example `lsto.KingdomOfGod`), store it as `"ref": "lsto.KingdomOfGod"` instead of `"id"`; the link becomes `https://ref.ly/logos4/Factbook?ref=lsto.KingdomOfGod`. Link items with `"fb": ["Key"]` on PEOPLE, PLACES, TERMS, WORDS or custom cards, and list the episode's keys in `"factbook"`.

### PDF

`"pdf": {"file": "...pdf", "href": "../assets/...pdf", "pages": 18, "size": "1.7 MB"}` adds the Download PDF for Goodnotes button. `file` is the filename in `bible/assets/`; `href` is the path from the episode page. The hub list `pdf` value is `assets/...pdf`, relative to `bible/`. No share-sheet buttons: they fail silently in some in-app browsers.

Copy the finished PDF into `bible/assets/`, set `pages` and `size` from that file, and point both the episode JSON and the hub list at it.

### Episode-specific sections (added with Episode 3)

- `voices`: Old Testament radar cards from a `VOICES` array (`n, ot, otBook, otCh, otText, nt, ntText, note, src`). Each numbered badge pings when it scrolls into view.
- Any section with `"echoes": true` renders the `ECHOES` then/now cards (Episode 2 uses `exodus`, Episode 3 uses `elijah`).
- `WITNESSES` (`who, when, src, text`) adds an "Early witnesses" block to Background; `CAREFUL_INTRO` adds a note above the Careful reading list.
- Section `quote`, `quoteCite` and `quoteBg` (gold, teal, violet, coral, sky) set the closing quote. `quoteBgs` sets the two summary quote colors.
- `heroIcon: "dove"` swaps the star for a descending dove with ripples and a sky title gradient. `method.mark` picks the highlighted phrase.
- `mapDecor` accepts `viewBox`, `areas` (dashed shaded regions), `lakeStroke`, `riverWidth`, `riverFlow` (animated current), `pinSize`, `noLeaders`, and decorative labels (`"decor": true`).

### Added with Episode 4

- `tests`: three "test" cards from a `TESTS` array (`n, theme, emoji, color, title, offer, offerRef, answer, answerRef, src, srcBook, srcCh, srcText, misused?, israel, israelSrc, israelRefs, note`). Each card stamps "It is written" as it scrolls in. An optional `EDEN` object (`h, text, ref, book, ch, video, added, refs`) adds a Genesis card below, and `figures.tests` adds pictures.
- `heroIcon: {"emoji": "📜", "orbit": ["🍞", "🏛️", "👑"], "gradient": "desert"}` shows any emoji hero with orbiting icons (hidden on phones) and a coral-gold-teal title.

### Added with Episodes 5 to 9

- `feature: "<KEY>"` on any section renders cards from the data array `KEY`: `{n, emoji, color, kicker, title, stamp, left?, right?, src?, lines[], note?}`. `left`/`right` are `{who, ref, book, ch, text, tone, plain?}`. `src` is `{ref, book, ch, text, icon}` for an LSB verse, or `{who, text, icon}` (no `ref`) for a non-LSB source. `lines` are `{tag: "v" | "b", text, refs[], label?}` (video or background).
- `ladder: {title, rows: [{ref, short, book, ch, text, tail, lvl, hl, hlnote, color, mark}], note}` draws stepped rows (chiasms, Beatitudes, the Lord's Prayer). `lvl` sets the indent, `hl` marks the peak, `tail` is the repeated refrain. It renders before the feature cards.
- `figures[<section id>]` adds pictures under any section. Image files live in `bible/assets/`.


## Adding a book series (added with Romans, Nov 2026)

Each book gets its own hub and episode list; Matthew keeps its original paths.

- Pages: `bible/<book>-N/index.html` (copy `_template`, set `data-study="<book>-N"`, title and description). Data: `bible/data/<book>-N.json`.
- Episode list: `bible/data/<book>-episodes.json` with `book` (display name) and `hub` (folder, e.g. `"romans/"`). Matthew's list stays `episodes.json`.
- Hub: `bible/<book>/index.html` with `<body data-series="<book>-episodes" data-base="../">`. `hub.js` reads the series file, so title, "Read <Book>" link and search hint come from the data.
- `bible/data/series.json` lists every book study (`title`, `data`, `href`, `emoji`, `color`). Both hubs draw it as the "Book studies" strip and compute each book's ready-page count from that book's episode list. Add the next book there when its hub and list exist.
- `study.js` picks the episode list from the page id prefix (`matthew` → `episodes.json`, otherwise `<book>-episodes.json`) and takes `BOOK` and the hub link from it, so crumbs, prev/next and "Read <Book>" work for any book.

Romans and Hebrews follow the same four published files as Matthew: episode JSON, `index.html`, PDF in `bible/assets/`, and a hub-list entry with `page` and `pdf`. After adding a Romans or Hebrews episode, run `node tools/check.js` from the repo root the same way.
