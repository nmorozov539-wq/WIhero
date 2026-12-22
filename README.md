# WI Hero

A SillyTavern extension that replaces the World Info editor and adds story
logic to your lorebooks. With it, entries can wait until the story reaches a
point, and retire once it moves past.

**Install:** in SillyTavern, open **Extensions** → **Install extension**, paste
`https://github.com/nmorozov539-wq/WIhero` and install. See SillyTavern's
[extension docs](https://docs.sillytavern.app/extensions/) for details.

> [!WARNING]
> **It takes over SillyTavern's World Info editor.** The World Info button
> opens WI Hero instead of ST's editor. Your books stay normal ST lorebooks.
> To get ST's editor back, disable or uninstall WI Hero in ST's extension
> manager (WI Hero's own Enabled switch only pauses the story logic).
>
> **Other World Info extensions can conflict with WI Hero.** Earlier tests
> covered selected combinations on SillyTavern 1.19.0. WI Hero has also been
> tested on SillyTavern 1.19.1 and 1.20.1.

> [!CAUTION]
> **WI Hero is in testing.** Expect bugs. Take a snapshot or export a book
> before you try it on one you care about.

> [!NOTE]
> Rename books in WI Hero, not in SillyTavern's own editor. WI Hero carries a
> renamed book's story progress over to its new name in every chat, but it
> can't see a rename made in SillyTavern's editor, so chats would start that
> book's story over.

## Two modes

- **Normal mode** is a cleaner World Info editor: your books and entries as
  lists and pages, with every ST setting, on phones and desktop.
- **Hero mode** is a canvas of cards and links where you build the story
  logic. Link entries so one opens or closes another, glue entries together,
  swap their text as the story moves on, and more. Preview checks a pretend
  exchange against the book before you play it, and the **?** button explains
  anything on screen.
- **Trackers** let the model write an entry's text: gold, an inventory, a
  temporary configuration. WI Hero reads each reply for the tracker's line,
  sends the newest value, and rewinds it with swipes. Your preset can ask for
  the lines, or WI Hero can teach the model with one short instruction (the only
  thing WI Hero ever adds to the prompt, and only for books you switch it on
  for).

## Feedback and bugs

Please report bugs and send feedback through
[GitHub Issues](https://github.com/nmorozov539-wq/WIhero/issues). All
communication about WI Hero happens on GitHub. For a bug, it helps to include
your SillyTavern version, phone or desktop, and the book's JSON if you can
share it.

## Development

Run `node --test` for the Node suite. The [browser checks](e2e/README.md)
include both a synthetic harness and tests against a disposable SillyTavern
installation. See the [working notes](docs/README.md) for mechanics, designs
and ideas, and [AGENTS.md](AGENTS.md) for development and release checks.

## License

AGPL-3.0, the same license as SillyTavern. See [LICENSE](LICENSE).
