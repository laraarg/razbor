# Razbor: Russian Reader

Razbor is a browser extension that shows the stress, meaning and tables of forms of Russian words, with the likeliest reading coming first.
It works offline, using a dictionary stored on your computer. 

*Разбор* means "analysis" or "breakdown", which conveys the purpose of this tool, which is to take apart Russian words.

![A Russian text with stress marks, and a popup with the meaning and table of forms of one word](docs/popup.png)

## Install

Razbor works in Chromium-based desktop browsers. To use it:

1. Download the ZIP file from the [latest release](https://github.com/laraarg/razbor/releases/latest) and unzip it.
   Keep the folder, because the browser loads Razbor from there.
2. Open `<browser-name>://extensions` 
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the unzipped folder.
5. Reload any page that was already open.

## Use

**To look up a word:** hold Alt and double-click it or select it, right-click and choose "Look up".
Selecting several words works for expressions, such as *Добро пожаловать*. Escape closes the popup.

**To show stress marks on the whole page:** click Razbor's toolbar button. Click it again to remove them.

| On the page | Meaning |
|---|---|
| за́втра, no underline | The stress is known |
| сестры́, blue underline | Another stress is possible, but this one is likelier here |
| замок, red underline | The context doesn't decide, so no stress is shown |

When several readings fit equally well, the popup lists them all and lets you choose:

![A popup with two options: castle and lock](docs/tie.png)

## Good to know

- Razbor chooses with grammar rules and word counts. It doesn't understand what a text means, so it
  can be wrong. Where it chose between several stresses, about 94% were right in our test on Wikipedia sentences.
- Some words are missing, especially names and new words.
- Meanings are in English.

Found a mistake? [Open an issue](https://github.com/laraarg/razbor/issues) with the whole sentence.

## Privacy

Nothing you read or look up leaves your computer. See [PRIVACY.md](PRIVACY.md).

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to build Razbor and how the code fits together.

## Licenses

Font: Noto Sans, SIL Open Font License (`extension/font/OFL.txt`).
Code: MIT (`LICENSE`). Dictionary files: CC BY-SA 4.0 (`DATA-LICENSE.md`).
