# Proposed native fixes (not submitted)

Base: `7e8663cd9c184a550b37238218bdd32c6efc68e9` (1.19.0).

## Vector Storage: remove all adjacent retrieved messages from prompt history

With chat retrieval enabled, Retain 1, Insert 2 and a permissive score threshold, retrieve two adjacent older messages. The final prompt contains the second retrieved message both in Past events and in its original history role. The forward iterator skips the next selected element after splice shifts it left. Iterate backwards while removing selected messages so every original is removed. This affects the shared Text/Chat Completion interceptor and does not delete saved chat history.

Regression: run `regression.mjs ST_ROOT`; adjacent selected messages fail on base and pass with patch. Nonadjacent, protected and no-match cases pass. Native mock-backed Playwright checks reproduce base duplication and verify a single copy with the patch.

## Branch command: default empty argument to last message

Execute `/branch-create` in a five-message chat. Help promises last message; base opens a greeting-only branch. The parser supplies empty string and `Number('')` yields 0. Fall back before numeric conversion for empty/whitespace text, keeping explicit zero and existing validation.

Native live checks: absent => five messages, explicit 0 => one, explicit 2 => three; invalid text, 99999, -1 and 1.5 leave the chat unchanged. Base absent => one. Hero disabled and absent after reload in all runs.
