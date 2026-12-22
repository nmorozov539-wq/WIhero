# Greetings as logic pieces

A greeting answers one question about a single-character chat. **Which opening did we start with?** The answer is an event at message zero. It can satisfy conditions throughout the chat. The greeting card has no text of its own to send to the model.

## One book, two characters

Suppose a global book has an entry called *Shipwreck*. It uses the keyword *beach* and has one Waits for condition, Alice’s Alt 2. Assume no other restrictions.

| Opening | What happens when “beach” matches? |
| --- | --- |
| Alice, Alt 2 | The opening satisfies the gate. SillyTavern can include Shipwreck. |
| Alice, main greeting | The condition is present and unmet. WI Hero holds Shipwreck back. |
| Bob, any greeting | The engine drops the Alice condition. That leaves no gate, so Shipwreck can appear. |
| Alice, Alt 2 after its stored fingerprint stopped matching | The condition remains unmet until repaired. |

**A greeting gate alone cannot restrict an entry to Alice.** The third row is the surprising case. It follows from a decision to let authors share a book across characters. An earlier implementation let one character’s opening fire or break another character’s rules. WI Hero now filters the rules by avatar while keeping all of them in the book.

The same distinction matters in a mixed row. If Shipwreck waits for **Alice Alt 2 AND Storm**, Bob still needs Storm. If the only items in a row belong to other characters, the whole row disappears. Dropping the only Closes when row removes that way of closing the entry. It does not close it immediately.

## What connects to a greeting?

- An entry can use it in **Waits for**, **Closes when** and a mask’s opening or closing conditions.
- On the greeting card, **Gates for** and **Closes for** write the rule onto the destination entries. A pack link writes to the members. The avatar filter also applies to those rules and to `gatedBy`.
- A greeting only has outgoing connections. It cannot itself wait for another event, take a mask, hold another entry with glue, or have Once or Who triggers. Use a Moment for an event that happens later.
- Opening a gate still leaves SillyTavern’s usual activation and prompt budget checks in place. A matched greeting does not force the entry into the prompt.

## Which character appears in Hero?

| Context | Greetings drawer |
| --- | --- |
| Single-character chat | The chat’s character wins for every book, even a book linked only to somebody else. The usual book activation rules still apply. |
| No chat, one available linked character | Hero selects that character and starts with the drawer collapsed. |
| No chat, several available characters | Choose character opens a picker. Choosing one expands the drawer. |
| No chat, no available character | No drawer. |
| Group chat | No greeting cards, Preview starts or runtime greeting logic. |

With no chat, the choices come from main and extra book links, deduplicated by avatar. A chat link alone supplies no character. The choice lasts for the current book view and affects editing only. It never writes chat state. Opening a chat, leaving the book or losing the selected link clears the choice.

Use the dot beside a greeting to place its card. A saved rule can also put it on the canvas. Folding the drawer leaves placed cards alone. Switching characters hides the other character’s cards, links and related problems. Search leaves the source control visible even when no greeting matches.

**Unlinking** removes a character from the no-chat choices. It preserves the stored rules. If the book is still active by another route, those rules can work again in that character’s chat.

## How the opening is identified

[openingGreeting](../../src/chat-state.js) checks the first message. User and system messages do not qualify.

1. With swipe data, WI Hero uses the selected swipe index. An available swipe list must have the expected number of greetings. A missing index defaults to zero when a list exists. An invalid index fails.
2. Main is number 0 and Alt 1 is number 1. When the character has no main greeting, SillyTavern leaves it out, so swipe 0 means Alt 1.
3. Without either a swipe list or an index, only a sole main greeting can qualify. Its trimmed text must match exactly.

Editing the first chat message can preserve swipe identity. Editing the character card can invalidate a stored reference. Those are separate checks. Swiping the opening before the first reply changes the event used for the branch. A similar phrase in a later reply never counts.

## Can a greeting set a tracker?

Yes. The [tracker reader](trackers.md#21-reading) reads the opening message for a line in the book’s syntax. Alice’s shipwreck opening could start Gold at 0 and her other opening at 100. That works even if nobody placed a greeting card or connected a gate. The tracker reads the text. A greeting condition checks which opening was selected.

## Storage, export and repair

A rule in a book can contain this reference.

```js
{ greeting: 2, char: 'Seraphina.png', name: 'Seraphina', fp: '...' }
```

The avatar filename and number identify the greeting. The name is a fallback label. The fingerprint checks the first 200 characters of the trimmed card text. An edit beyond that prefix can go undetected. WI Hero never uses a fingerprint to hunt for a replacement.

- **Changed text or order.** Use Re-pick when the number exists and the fingerprint no longer matches.
- **Missing character or number.** Open the book menu’s Unavailable greeting rules sheet. Repoint changes all matching references in the book through the normal undo path. This also helps after importing a book on a different installation.
- **Nicknames.** The drawer accepts a local name of up to 40 characters. The original Greeting or Alt number remains available. When the fingerprint changes, review the nickname separately. Keeping a nickname does not repair a logic link.

Book JSON carries rules on the affected entries. Placing or naming a card creates no metadata entry. Nicknames live in `settings.books[book].greetingNames[avatar][number]` alongside a fingerprint and follow the local book through rename, duplication and deletion. They stay out of JSON exports.

For each loaded book with a matching compiled reference, the runtime records the opening under `<book>/@<avatar>:<number>`. Two loaded books can use the same opening independently. A rename migrates those keys. Legacy keys without a book are inert.

## Where to check a discrepancy

- [Drawer selection and repair](../../src/ui/greetings.js) and [selection tests](../../test/greetings.test.js)
- [Rule compilation](../../src/engine/model.js), [opening state](../../src/engine/turn.js) and [condition evaluation](../../src/engine/rows.js)
- [Browser checks](../../e2e/greetings.mjs) for the drawer and canvas
