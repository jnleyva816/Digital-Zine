# Decisions

The owner's decisions, one file each. Read this index, then only the file you need. Do not reopen a decision; argue against one only as **Challenges a decision**, and leave it to the owner.

To add one: copy the shape of an existing file, take the next number, and add one line here in the same PR. When a decision replaces another, edit the old file to say so instead of deleting it.

- [0001](0001-product-scope.md) **Product scope**: what is in and out of this version
- [0002](0002-fujifilm-recipes.md) **"Recipe" means a Fujifilm film-simulation recipe**: recipe fields, maker notes, no food recipes
- [0003](0003-stack.md) **Stack**: frameworks and services
- [0004](0004-plans-and-billing.md) **Plans and billing**: Free and Pro, portal, refunds, disputes, tax
- [0005](0005-admin-role.md) **Admin role**: roles, View as Free
- [0006](0006-admin-panel.md) **Admin panel**: deactivate, delete, audit log, re-auth
- [0007](0007-social-features.md) **Social features**: comments, likes, profiles, Discover, QR codes
- [0008](0008-mini-zine.md) **Mini zine**: photo counts and spare pages
- [0009](0009-editor-and-publishing.md) **Editor and publishing**: slugs, publishing, deleting zines
- [0010](0010-public-viewer-and-addresses.md) **Public viewer and addresses**: `/z/<creator>/<slug>`, redirects, byline, 404s
- [0011](0011-pdf-export.md) **PDF export**: owner-only, Pro, no email
- [0012](0012-uploads-storage-and-quotas.md) **Uploads, storage, and quotas**: JPEG only, AVIF, 2 GB quota, Free limits, deleting photos
- [0013](0013-boards.md) **Boards**: multiple boards, moving and deleting
- [0014](0014-photo-names-and-edits.md) **Photo names and edits**: names, crops, frames
- [0015](0015-saved-recipes.md) **Saved recipes**: recipe library and matching
- [0016](0016-rate-limits-and-client-ip.md) **Rate limits and the client IP**: limits per route, `TRUSTED_PROXY_HOPS`
- [0017](0017-large-boards.md) **Large boards**: paging and windowing
- [0018](0018-migrations.md) **Schema migrations**: migrations versus `db push`
- [0019](0019-landing-and-sign-up.md) **Landing page and sign-up**: `/`, `/signup`, email verification, Google linking
- [0020](0020-testing.md) **Testing**: TDD, which tests run where, Done
- [0021](0021-agent-workflow.md) **Agent workflow and context**: tickets, handoff page, this folder, `AGENTS.md`
- [0022](0022-creator-profiles.md) **Creator profiles**: optional handles, renames that redirect, byline link
- [0023](0023-private-zines.md) **Private zines**: access codes, unlock cookie, what stays hidden
- [0024](0024-design-language.md) **Design language**: Darkroom and Archival Paper, fonts, accent, motion, surfaces
- [0025](0025-rounded-surfaces.md) **Rounded surfaces**: radius scale, pill buttons, soft shadows, 3:1 control edges (amends 0024 surfaces)
- [0026](0026-testing-by-risk.md) **Testing by risk**: the risk table, visual changes skip test-first, fast and API test projects
- [0027](0027-darkroom-rollout.md) **Darkroom rollout**: semantic variables only, DESIGN.md proposals confirmed, 400 ms flip and turn
- [0028](0028-darkroom-gated.md) **Darkroom gated**: dark variables apply only under `<html data-darkroom>` until every screen is migrated (amends 0027)
- [0029](0029-original-fonts.md) **Original fonts**: Georgia, Inter/system sans, and system mono in the app; the DIG-148 fonts are reverted (amends 0024 and 0027 on fonts)
- [0030](0030-zines-boards-redesign.md) **Zines and Boards redesign**: deleting a board moves its zines, optional photo delete, Update zine saves live, hand-rolled board drag
- [0031](0031-social-batch.md) **Social batch**: order of DIG-113 to DIG-118, 1,000-character comments, search timed on 100k zines
- [0032](0032-likes.md) **Likes**: removed photos keep hidden likes, creators may like their own work, 120 an hour, a heart on each photo
- [0033](0033-follows.md) **Follows**: the feed at /following (desktop nav and account menu), counts only, verified accounts, 60 an hour
- [0034](0034-discover.md) **Discover and Trending**: weights and a 3-day half-life, 2 per creator per page, follows record their zine, opt-out in Share settings, linked from the public header and studio
