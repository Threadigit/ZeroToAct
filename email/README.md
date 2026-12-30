# Welcome email

`welcome.html` is the body of the email a new community member receives. It
lives here so it can be reviewed and diffed; the copy that actually sends is
pasted into the `welcomeHtml()` function of the "ZeroToAct Onboarding" Apps
Script. Change it here first, then paste, then deploy a new version.

It is a fragment, not a document: no `<html>`, `<head>` or `<style>`, because
Gmail strips those unreliably and there is nowhere to put them when the body
is handed to `GmailApp.sendEmail`. Everything is inline.

It contains no backtick and no `${`, so it can sit inside the JavaScript
template literal unescaped. Keep it that way.

## Why it looks the way it does

No media queries. Gmail's handling of them is inconsistent across its own
apps, so the layout has to work at every width without them. That rules out
three-across cards that collapse on small screens, so the cards stack at all
widths instead.

The three "What ZeroToAct is" cards were table cells at `width="31%"`. Table
cells do not stack, so on a 360px phone each card was about 90px wide and the
text broke after two words.

Other things that were fixed at the same time: side padding was 48px, which
left 264px of content on a phone; padding on a `<table>` element, which
Outlook ignores; `<hr>`, which several clients render inconsistently, now a
1px div; footer links in a right-aligned cell, which squashed on narrow
screens, now centred and wrapping; and the call to action, now a full-width
block rather than an inline button.

Added: a hidden preheader, so the inbox preview is a sentence we chose rather
than the first words of the header.

## Checking a change

Render it at 360, 390 and 700 pixels and confirm there is no horizontal
overflow at any of them before pasting it back.
