# License of the dictionary files

The MIT license in `LICENSE` covers the code only. The generated files in `extension/data/`
are adapted from the works below and are available under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

- **English Wiktionary**, by its contributors: <https://en.wiktionary.org>.
  CC BY-SA 4.0 and GFDL. Extracted by [Kaikki](https://kaikki.org/dictionary/Russian/)
  using wiktextract.
- **OpenRussian**, by its team and contributors: <https://en.openrussian.org>.
  CC BY-SA 4.0. Taken from <https://github.com/Badestrand/russian-dictionary>.
- **UD Russian GSD**, by its contributors:
  <https://github.com/UniversalDependencies/UD_Russian-GSD>. CC BY-SA 4.0. Used only
  to count how often words occur (`"seen"` in the files).

**Changes made:** kept only words, stress, meanings and grammatical forms; removed
pre-1918 spellings; merged the two sources; split the result into small files.
Entries from OpenRussian are marked `"source": "openrussian"`. A Wiktionary word
that had no table may have received its forms from OpenRussian.
