# Social batch: order, comment length, search seed

Decided: owner, 4 Dec 2026, DIG-113 to DIG-118.

- **Order.** Comments and blocks (`DIG-114`) first, then likes (`DIG-113`), follows (`DIG-115`), and Discover (`DIG-116`), each branch stacked on the one before so their migrations do not conflict. Search (`DIG-117`) and sharing (`DIG-118`) branch off `main`.
- **A comment is at most 1,000 characters**, counted after trimming and folding blank lines.
- **Search is timed on 100,000 zines from 20,000 creators**, seeded locally.

How it was built (DIG-114, not owner decisions): comment routes sit under the zine's address, `/z/<owner>/<slug>/comments`, so a private zine's unlock cookie reaches them. A block works both ways for comments. Turning comments off hides the existing ones. Limits: 30 comments, 20 reports, and 30 blocks an hour per person.
