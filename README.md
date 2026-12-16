# DEFSUNETCG

A Pokémon TCG inventory and collection manager that runs entirely in the browser of an Android phone.

**Your data never comes here.** This repository holds only the app's code and its icons. Cards, photos, prices and sales are saved in the browser of each device, in a separate local database. Nobody who opens the app can see anyone else's records.

- `docs/` the finished app, served by GitHub Pages
- `src/` the source code, `public/` the icons, `tools/` the card list builder, `tests/` the tests

Build with `node build.mjs --site`. Run `node tools/check-public.mjs .` before publishing: it stops if a backup, photo, key or e-mail address is present.

Card data and images come from [TCGdex](https://github.com/tcgdex/cards-database) (data: MIT). Photos of special reverse versions come from TCGplayer.

One Piece card numbers, names and sets come from [punk-records](https://github.com/buhbbl/punk-records), a copy of the official card lists. Riftbound ones come from [riftbound-card-data](https://github.com/Dystorted888/riftbound-card-data), taken from Riot's public card gallery. Pictures of both games are loaded from DotGG, an unofficial fan site, and are not stored in this repository.

DEFSUNETCG was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project. One Piece cards: © Eiichiro Oda/Shueisha, Toei Animation, Bandai.

 Each image is downloaded by the user's own device. Pokémon and card images belong to their owners. This is an unofficial personal project.

## Market research

Cardmarket price guide figures for Pokémon are read by the user's own device through TCGdex, or from a price file that the user downloads from Cardmarket. eBay, ALT, Komp and Card Ladder are only opened for the user, who writes results down by hand; nothing is collected from them. Exchange rates: European Central Bank, through frankfurter.dev. This repository contains Cardmarket product numbers, and no prices.
