# Catch up

When replies were written while WI Hero was off (or before it was installed), Catch up replays the skipped turns through the engine, oldest first, using Preview's matching and the loaded books' story rules. Keep as is carries the old state to the newest reply; Start from here resets the story state.

Catch up reconstructs each historical turn's character filter context from the chat itself:

- In a single-character chat, the active character is the chat's character. In a group chat, the replying character comes from the reply's recorded avatar metadata.
- The active persona comes from the user message's recorded persona avatar. If a message has no recorded persona, that context stays unknown.
- Character tags come from the character's **current** tag assignments, because SillyTavern's chat messages do not record historical tags. Changing a character's tags today can therefore change how Catch up interprets an older conversation.

When a skipped turn depends on character, tag or persona context that cannot be rebuilt, Catch up refuses the whole replay and writes no snapshots, leaving Keep as is and Start from here available. Deterministic blocks that do not depend on the missing context (such as a missing secondary keyword, an unmet story gate, a closed entry or a rider whose host cannot fire) still resolve normally.
