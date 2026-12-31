# Ideas from Refine, Mockup and Spec

The product owner, designer and spec writer can add ideas to the card's project when you ask, or when you pick yes to
"Make this an idea?". So a piece you cut from a card is no longer lost in its Out of scope. They can also split a card:
it stays phase 1, and the later phases wait for it.

## Detail
- Ported from Martin's `6f6a296b`. The project chat's own rule, never to offer an idea, is unchanged.
- A card's session can't start or edit an idea, give it pictures or make it wait for another card than its own.
- "Make this an idea?" carries no "(Recommended)": on a minor or small card the hive takes a recommended answer by itself.
  Only the role text and the tool's description say so.
- Each idea ends in "Came up while shaping “…”: /hive:read <id>.", so its product owner reads this card.
- The same title and text from the same card is refused as already added, from any lane or start, since a message can reach
  a session twice when the plan's limit lifts. An idea you deleted for good or dropped can be added again.
- The spec keeper and an amendment's turns ride in the spec writer's session and don't get the tools: nobody is in that
  talk.
- The text is `roles/shared/ideas.md`. A session that was running before keeps the role text it started with, but gets the
  tools at its next turn, with their own descriptions.
