# OpenZupu user guide

[Installation and deployment](../README_EN.md) · [中文](USER_GUIDE.md) · [Live demo](https://openzupu-demo-web.vercel.app/login)

## First visit

Select **Explore as a guest** on the demo login page. The initial sample has over 200 people across four books for the Zhang, Li, Chen and Wang families. Guests can view records and trees, but cannot create, edit or delete records. Public registration is disabled. The service may take a moment to start.

On a self-hosted instance, go to `/login` and choose **Create account**. Enter a username, email address and password. In **Family library**, select **New book**, enter a title and optional description, then choose **Create and open**. You own the book you create. To join another book, give its owner your username.

## Find a person

1. Search book titles and descriptions in the library. Switch between grid and list layouts or sort by recent updates, size or title. Each book shows its person and source counts.
2. In **People**, search for a name, alias or generation character. Filter by generation and living status. Where names coincide, compare dates, relatives and citations.
3. Select a name to open a profile or **Tree** on the same row to start from that person. If a record seems missing, clear the filters and check your book and access rights.

## Document a family

For a father and child, add both people first. In the father's **Relatives** section, select the child and choose the relationship indicating that the current person is the father. Save and verify the reverse link in the child's profile. Record adoptive relationships separately and keep the original sources. Review existing links if the system reports a duplicate or a cycle.

- **Names and dates** — Keep recorded aliases and sibling rank. An original expression such as “清咸丰三年” is acceptable. Leave unknown dates blank and verify living status separately.
- **Places** — Distinguish native place, ancestral home and residence. Look up a place before creating one. Select it on the profile and save the association. The place directory is shared across the instance. Avoid private household addresses.
- **Portraits and occupations** — The profile accepts JPG, PNG or WebP portraits up to 10 MB. Record positions, distinctions, social ties and custom fields separately. Wait for confirmation before leaving a changed profile.
- **Citations** — Register a book, author, source type, volume and page under **Sources**. On the profile, choose the fact and source, then record the quotation separately from your interpretation. Assign high, medium or low confidence. If accounts disagree, cite both and describe the discrepancy.

## Review the lineage

In **Generations**, enter the poem and the first generation it covers. If “守 浩 绍 中” starts at generation 12, “中” belongs to generation 15. Review the range, select **Save poem**, then **Check saved records**. Review flagged names, sibling groups and parent–child generations against the original documents. Checks depend on the records available.

Under **Tree**, choose a root person and explore ancestors, descendants, fan charts or vertical layouts. For printing, choose the branch and generation range and hide living people where appropriate. Inspect orientation, page breaks, names and connectors in print preview. Print filters do not remove records from exported data.

Expand groups in **Statistics** to see their members. The lifespan estimate uses differences between recorded birth and death years. Check the sample size. In **Timeline**, search by person, year or place. Historical dates that cannot be converted retain their original wording. **Map** requires coordinates and online map tiles. Lines connect recorded places. Dates and actual travel routes require independent evidence. Shared DNA marker scores rank search results and do not indicate the probability of kinship.

## Invite contributors

In **Members**, enter the exact username of a registered contributor and assign a role.

| Role | Scope |
| --- | --- |
| VIEWER | Read records and use available exports |
| EDITOR | Add, update and import records |
| Project ADMIN | Edit the book. Owners retain membership management |
| OWNER | Manage members and book settings |

System administrators have instance-wide privileges. Ordinary contributors cannot see other members’ email addresses. Coordinate before editing the same profile and check the latest version before saving. Registration alone never grants access to someone else's book.

## Import, export and recovery

Open **Data**, check the book title and export a copy before importing anything. The interface accepts files up to 5 MB. Request encoding can increase the final size.

| Format | Use and limits |
| --- | --- |
| GEDCOM | Exchange people and relationships. Test a small file and check names, dates, spouses and parent–child direction. Avoid repeated imports |
| JSON | Merge records into the same book. Matching IDs may be overwritten. Missing items are not automatically deleted. Investigate any cross-book ID conflicts |
| CSV | Export separate person and relationship tables. Import IDs and historical dates as text in spreadsheets |
| GraphML | Export nodes and edges for graph analysis |

Single-book exports omit cross-book links. Downloads may contain information about living people and other sensitive records. Restrict access to exported files. JSON omits accounts, permissions, audit history and some extended records. For full recovery, maintain and test PostgreSQL backups.

## API features

Use the API for OCR, federation and MCP. See `/api/docs` on your installation for the endpoint reference.

- Submit `imageUrl` to `POST /api/projects/{projectId}/ai/ocr` as a Base64 PNG or JPEG data URI. The original image must be at most 3 MiB. The current model recognizes traditional Chinese. Check the transcription against the scan.
- Federation shares only deceased individuals explicitly marked `Public`. Check authorization, scope and the remote project before configuring peers. Eligible searches can be anonymous when no peer keys are configured.
- Find MCP tools at `/api/mcp/tools` and invoke them through `/api/mcp/call`. Authentication and project permissions apply. The demo guest can only invoke read operations.
