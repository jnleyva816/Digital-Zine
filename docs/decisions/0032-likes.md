# Likes

Decided: owner, 4 Dec 2026, DIG-113.

- **A photo removed from a zine keeps its likes, hidden.** They show again if the photo comes back. An editor save never deletes likes.
- **Creators may like their own zine and photos**, under the same rules as everyone else.
- **One limit of 120 likes and unlikes an hour per person**, zines and photos together.
- **The photo like is a heart on each photo**, 44 px, with its count. It always shows on touch screens. On screens with a mouse, a heart nobody has pressed appears on hover or keyboard focus; once a photo has likes, the heart and count always show.

How it was built (DIG-113, not owner decisions): the like routes sit under the zine's address, `/z/<owner>/<slug>/likes` (PUT likes, DELETE unlikes, body `{}` or `{ assetId }`), so a private zine's unlock cookie reaches them. A block either way stops a like. Only photo pages get a heart, not recipe cards. Likes by deactivated accounts are not counted. A photo like is keyed to zine + asset, so it survives an editor save, and deleting the photo deletes its likes.
