# DEFSUNETCG

A Pokémon TCG inventory and collection manager that runs entirely in the browser of an Android phone.

**Your data never comes here.** This repository holds only the app's code and its icons. Cards, photos, prices and sales are saved in the browser of each device, in a separate local database. Nobody who opens the app can see anyone else's records.

- `docs/` the finished app, served by GitHub Pages
- `src/` the source code, `public/` the icons, `tools/` the card list builder, `tests/` the tests

Build with `node build.mjs --site`. Run `node tools/check-public.mjs .` before publishing: it stops if a backup, photo, key or e-mail address is present.

Card data and images come from [TCGdex](https://github.com/tcgdex/cards-database) (data: MIT). Photos of special reverse versions come from TCGplayer. Each image is downloaded by the user's own device. Pokémon and card images belong to their owners. This is an unofficial personal project.
