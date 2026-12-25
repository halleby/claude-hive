# The designer stops offering Claude Design

The designer no longer suggests a mockup in Claude Design. It makes the HTML pages itself.
You can still ask for Claude Design: it then writes the starting prompt, and takes the link you paste.
No session can open that link, so it asks for screenshots, exported files or a description of the screens.

## Detail
- Ported by hand from upstream `57f27934`.
- `mockup.test.ts` pinned the old offer in the designer's first message. That test was edited with the person's yes.
- The Mockup panel still says "Give the designer a path to exported screens, or the spec goes by the chat alone." It
  doesn't name screenshots. Upstream left it too, and `MockupPanel.test.tsx` pins the words.
