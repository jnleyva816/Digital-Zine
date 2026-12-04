# Follows

Decided: owner, 4 Dec 2026, DIG-115.

- **The Following feed lives at `/following`**, linked from the studio's desktop navigation and the account menu. The phone's bottom bar stays at four tabs.
- **Profiles show counts only**: followers and following, with no lists of who follows whom.
- **Only verified accounts can follow**, the same rule as comments and likes. Anyone signed in can unfollow.
- **One limit of 60 follows and unfollows an hour per person.**

How it was built (DIG-115, not owner decisions): `PUT`/`DELETE /api/users/<publicId>/follow`, beside the block route. No one follows themself or across a block, and a block deletes the follows both ways in the same transaction. The feed lists published public zines (decision 0023) by active creators the reader follows, newest first, 20 to a page, leaving out anyone blocked either way. Counts leave out deactivated accounts. The zine page shows a Follow button in its byline, without counts, and none to the creator.
