# DEW Social Studio — isolated MVP

This module is intentionally separate from the live storefront, admin order workflow and production Worker.

## Open locally
Open `social-studio.html` in a modern browser, or serve the repository with any static HTTP server.

## Included
- Responsive DEW-branded workspace.
- Egyptian-Arabic content idea starter bank for lip balm, SPF50 sunblock, rosemary hair kit, deodorant and brand story.
- Post composer for Reels, Stories, carousels and photo posts.
- Mixed creative workflow: UGC-style hook + real product footage.
- Approval queue with explicit approve, reject, edit and return-to-draft actions.
- Suggested test time slots and a simple planning calendar.
- Local browser storage for draft metadata.

## Important MVP limits
- Draft metadata is stored in the current browser's localStorage. It is not synced between devices/users and should not be used as the permanent production database.
- Selected media is previewed locally only; media files are not uploaded or persisted after the browser session.
- There is no AI model, AI voice generation, video rendering, Instagram/Meta API connection, publishing, or real analytics integration in this MVP.
- Approving a post only marks it as approved for manual scheduling. It never publishes.
- Suggested posting windows are hypotheses to test, not claims about the best time for the DEW audience.

## Free-first operating workflow
1. Record product footage on a phone.
2. Edit with free CapCut features or Canva Free.
3. Use the idea bank and composer to prepare Egyptian-Arabic hooks, voiceover script and caption.
4. Review the exact product, offer, price, spelling and substantiation.
5. Approve inside Social Studio.
6. Manually schedule in Meta Business Suite.
7. Record actual reach, watch time, saves, shares, follows and attributable orders from Meta/DEW reporting.

## Production integration plan
Before connecting to the live admin, implement server-side persistence and role checks in the DEW staging Worker/D1 database, media storage in object storage, and a Meta professional-account OAuth flow with least-privilege permissions. Keep tokens server-side. The publishing endpoint must reject any post whose status is not explicitly approved and should require a second explicit scheduling action. Do not put secrets in client JavaScript or localStorage.
