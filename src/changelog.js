// The in-app changelog, shown in ☰ → Patch notes.
//
// Written for the people using WI Hero: what changed and where, in plain words, with no internal names, numbers or
// file paths. Add one entry at the top for every update, newest first, and keep the top version in step with
// manifest.json (test/changelog.test.js checks both). Group the lines by the place they affect.
export const CHANGELOG = [
    {
        version: '0.50.5',
        date: '2026-12-31',
        groups: [{
            title: 'Pools',
            items: [
                'Choose Pool to draw a zone around entries. Use Alias to add a pack while keeping its original layout.',
                'Connect a Moment, tracker or gate to Draw when. Each draw picks one eligible candidate at random without repeats.',
                'Turn on Allow simultaneous episodes to draw while an earlier episode is still open.',
            ],
        }, {
            title: 'Chat bubble',
            items: [
                'Open Pools to draw manually, see what remains and check the last request. Use Activated and Trackers to inspect the current chat.',
            ],
        }, {
            title: 'Canvas',
            items: [
                'Links now curve smoothly into sockets while keeping the arrow visible.',
            ],
        }],
    },
    {
        version: '0.50.4',
        date: '2026-12-31',
        groups: [{
            title: 'Sharing a book',
            items: [
                'Choose Save shared layout before exporting to include card positions, pack sizes and edited links in the book.',
                'Your own arrangement takes priority. Choose Use shared layout to try the author’s arrangement, then Undo to switch back.',
                'Choose a default speaker and format for new trackers. Existing trackers keep their settings.',
            ],
        }, {
            title: 'Packs and aliases',
            items: [
                'Drag an alias to move it inside its pack. Tap it to edit its settings, with more room for priority on phones.',
                'Links leaving a pack now go around the zone to reach outside entries.',
            ],
        }],
    },
    {
        version: '0.50.3',
        date: '2026-12-31',
        groups: [{
            title: 'Pack aliases',
            items: [
                'Choose Alias, then tap a placed entry and a pack. You can also drag a copy into the pack while Alias is selected.',
                'Look for a dashed card with an arrow. Edit it in the pack or under its original in the drawer.',
                'Set keywords, secondary keywords, strategy and probability for the scene. The highest priority replaces the original strategy. The first alias wins a tie.',
                'An alias can make a Waiting entry Open for links and trackers while the pack is Open. Closed and Off still win.',
            ],
        }, {
            title: 'Canvas and links',
            items: [
                'Moments can belong to packs. Take off canvas works on a selection and explains which cards must stay.',
                'Creating an entry in the drawer leaves it there. Hold empty canvas to create or place an entry at that spot.',
                'Tap a condition and choose Shape link to move sockets, add bends or change the curve.',
            ],
        }, {
            title: 'Trackers',
            items: [
                'Teaching starts on unless the book explicitly turns it off. New trackers listen to character replies. Advanced shows the speaker and write format.',
            ],
        }],
    },
    {
        version: '0.50.2',
        date: '2026-12-30',
        groups: [{
            title: 'Setting up your canvas',
            items: [
                'Plain lorebooks start with an empty canvas. Drag entries from the drawer or tap their dots to place them.',
                'Take off canvas keeps the entry in your book. Use the menu to clear unconnected entries from an older layout, or Undo to bring them back.',
                'The dots now follow the canvas as you pan and zoom. Cards can sit edge to edge.',
                'A stripe shows how each entry activates. Green means keywords, blue means Permanent and dashed purple means vectorized.',
                'Searching entries leaves the selected character’s greetings available.',
            ],
        }, {
            title: 'Packs',
            items: [
                'Select entries and tap Pack to wrap them together. You can also tap Pack and draw a box around entries or tap empty space.',
                'Drag a selection into a pack to add the whole group. The pack grows to fit and Undo reverses the drop in one step.',
            ],
        }],
    },
    {
        version: '0.50.1',
        date: '2026-12-30',
        groups: [{
            title: 'Hero mode',
            items: [
                'Hero opens directly on the Logic V2 canvas. Use the tabs to switch between the canvas, Preview and your notes.',
                'Open the entry panel and expand Greetings. Tap a dot to place a greeting or drag it to a spot on the canvas.',
                'Hold a card to move it on a phone. Fit and zoom sit above Undo and Redo.',
                'Older Hero books show a warning beside their name. Reimport a clean copy if you want to start fresh.',
            ],
        }],
    },
    {
        version: '0.50.0',
        date: '2026-12-29',
        groups: [
            {
                title: 'Logic V2 test build',
                items: [
                    'Open a book and choose Logic V2 from the menu. Tap a card to edit its rules or its note.',
                    'Connect a Moment or a character greeting to a scene. Pack members inherit the scene’s restrictions and can have their own requirements.',
                    'Choose Once met or While true for each group. All opening groups share one reply delay.',
                    'Turn words in a note into tracker fields. Waiting pauses writes and comparisons until the entry opens again.',
                    'Tap the book name to find a card or set tracker instructions. Save retries any unconfirmed edits.',
                ],
            },
        ],
    },
    {
        version: '0.49.1',
        date: '2026-12-19',
        groups: [
            {
                title: 'Home and books',
                items: [
                    'Home shows the current character’s main and extra books and the chat’s own book in a collapsible Current chat section.',
                    'Tap ⋮ on a book to open a linked character’s chat. If several characters use the book, choose one by name or portrait.',
                    'Long character names shorten to fit while the link icon and number of other links stay visible.',
                    'Tap the link chip on a book to find a character and add the book as their main or extra book. Replacing a main book keeps the old one as an extra by default.',
                    'Unused books show a short notice. The phone toggle now says Global or Not global.',
                ],
            },
            {
                title: 'Hero and editing',
                items: [
                    'Choose Export book from Hero’s book menu to download the current book.',
                    'On tablets in landscape, drag a card by its six-dot grip. Drag elsewhere to pan the canvas.',
                    'Android Back now saves primary and secondary keywords even when the keyboard is still open.',
                    'In keywords and entry content, typing an opening bracket adds its partner or wraps selected text. This works with (), [] and {}.',
                    'Type the closing bracket to skip over it, or press Backspace inside an empty pair to remove both brackets.',
                ],
            },
        ],
    },
    {
        version: '0.49.0',
        date: '2026-11-28',
        groups: [
            {
                title: 'Greetings in Hero',
                items: [
                    'Greetings can start their own scenarios again, with rules kept separate for each character.',
                    'Choose a character in the Greetings drawer below search. A book linked to one available character selects them automatically; an open chat uses its own character.',
                    'The character picker no longer covers the canvas. Choosing a character opens the folder, and collapsing it keeps your placed cards.',
                    'Give greetings your own display names, preview their scenarios, and repair rules whose character or greeting is missing.',
                ],
            },
        ],
    },
    {
        version: '0.47.2',
        date: '2026-11-27',
        groups: [
            {
                title: 'Startup',
                items: [
                    'SillyTavern starts faster; the editor is ready when you first open it.',
                    'Opening the World Info drawer shows a short loading note instead of a silent wait.',
                ],
            },
            {
                title: 'Home, books and search',
                items: [
                    'Large books open and scroll without the long freeze.',
                    'Home, the book list and Hero keep their place, selection and focused row while you work.',
                    'Search answers sooner, without the wait while every book is read.',
                    'Only a few recently used books stay loaded; the book you are in is kept ready, and leaving Home stops it counting in the background.',
                ],
            },
            {
                title: 'Entry page',
                items: [
                    'Opening an entry is quick again, even in books with thousands of entries.',
                    'Typing in a long entry stays smooth, and the text box grows with the text.',
                    'Saving and undo stay responsive, and undo is kept within a sensible memory limit.',
                    'The token count updates without interrupting typing.',
                ],
            },
            {
                title: 'Hero',
                items: [
                    'Taps, scrolling and Show chat state no longer redraw the whole canvas.',
                    'Links, badges and card details update in place.',
                    'Opening Hero is faster, and closing it gives the memory back.',
                ],
            },
            {
                title: 'Motion',
                items: [
                    'Reduced motion is respected everywhere.',
                    'A hidden tab stops animating and drawing the canvas, then catches up when you return.',
                ],
            },
            {
                title: 'Known',
                items: [
                    'Hero can still stutter on weak phones when it opens, when a card is tapped or when the wheel zooms.',
                ],
            },
        ],
    },
];
