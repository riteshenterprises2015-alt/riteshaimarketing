# Phase 10 Implementation Plan: Facebook Page + Instagram Account Connection

## Current State Analysis

### Existing Infrastructure (Already Built)
- **Database**: PostgreSQL with Prisma ORM, 16+ models including `SocialAccount`, `PublishedContent`, `WebhookEvent`, `AuditLog`, `Job`
- **OAuth Routes**: `/api/social/oauth/:platform` and callback for YouTube, Facebook, Instagram, LinkedIn
- **Social Publishing Service** (`apps/api/src/services/social-publishing/index.ts`): OAuth token exchange, Facebook/Instagram publishing, token encryption at rest
- **Social Accounts Model**: `platform`, `accountName`, `accountId`, `pageId`, `accessTokenEncrypted`, `refreshTokenEncrypted`, `tokenExpiresAt`, `scope`, `isActive`
- **Frontend**: `/social` page exists (basic), Navbar has Social Publishing link
- **Env Vars**: `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `FACEBOOK_REDIRECT_URI`, `INSTAGRAM_REDIRECT_URI`, `META_APP_ID`, `META_APP_SECRET`, `META_ACCESS_TOKEN`, `META_AD_ACCOUNT_ID`

### Gap Analysis for Phase 10

| Required Feature | Current Status | Gap |
|-----------------|---------------|-----|
| Facebook Page OAuth connect | Basic OAuth exists but uses user token, not page token | Need page access token exchange |
| Instagram Professional Account connection | Basic Instagram OAuth exists | Need IG business account discovery from FB page |
| Display account name/profile picture | Not stored | Add `profilePictureUrl` to SocialAccount |
| Display Page ID / IG Account ID | Partially (accountId) | Need proper separation of FB page ID vs IG account ID |
| Show connection status | `isActive` field exists | Need token expiry check, last sync |
| Show permissions granted | `scope` field exists (JSON) | Need to display parsed permissions |
| Show token expiry | `tokenExpiresAt` exists | Need to display and alert on expiry |
| Show last successful sync | Not tracked | Add `lastSyncAt` field |
| Test Connection | Not implemented | Add test API endpoint |
| Reconnect Account | Not implemented | Add reconnect flow |
| Disconnect Account | Exists (`DELETE /api/social/accounts/:id`) | Already exists |
| Multiple Pages/IG accounts | `socialAccount` allows multiple records | Already supports multiple |

## Implementation Plan

### Database Schema Changes

#### 1. Extend `SocialAccount` model
Add fields:
- `profilePictureUrl` String?
- `permissions` Json? (granted OAuth permissions)
- `tokenExpiryDate` DateTime?
- `lastSyncAt` DateTime?
- `isVerified` Boolean?
- `pageCategory` String? (Facebook page category)
- `instagramAccountId` String? (linked IG account ID)
- `instagramAccountUsername` String? (linked IG username)
- `accessTokenScopes` Json?

#### 2. New `InstagramAccount` model
- `id` String @id() @default(uuid()) @db.Uuid
- `userId` String @db.Uuid
- `facebookPageId` String? (linked FB page)
- `instagramAccountId` String
- `instagramUsername` String
- `instagramProfilePictureUrl` String?
- `accessTokenEncrypted` String
- `tokenExpiresAt` DateTime?
- `isActive` Boolean @default(true)
- `createdAt`, `updatedAt`
- Relations: user, facebookPage (SocialAccount)

#### 3. New `MetaWebhookSubscription` model
- `id` String @id() @default(uuid()) @db.Uuid
- `objectType` String (page, instagram)
- `callbackUrl` String
- `verifyToken` String
- `isActive` Boolean @default(true)
- `createdAt`, `updatedAt`

### New API Routes (Backend)

#### Meta Social Account Management
1. `GET /api/social/meta/accounts` - List all Meta accounts (FB pages + IG accounts) with full details
2. `GET /api/social/meta/oauth/facebook` - Initiate Facebook OAuth (page management scope)
3. `GET /api/social/meta/oauth/facebook/callback` - Facebook OAuth callback:
   - Exchange code for user access token
   - Get user's Facebook pages
   - For each page, get page access token
   - Store each page as a SocialAccount
   - For each page, check for linked Instagram account
4. `GET /api/social/meta/oauth/instagram` - Initiate Instagram OAuth
5. `GET /api/social/meta/oauth/instagram/callback` - Instagram OAuth callback
6. `POST /api/social/meta/accounts/:id/refresh` - Refresh token and refresh page data
7. `POST /api/social/meta/accounts/:id/test` - Test connection (call Graph API /me)
8. `POST /api/social/meta/accounts/:id/disconnect` - Disconnect account
9. `POST /api/social/meta/webhook/subscribe` - Subscribe to Meta webhooks
10. `GET /api/social/meta/webhook/verify` - Webhook verification challenge

#### WhatsApp Webhook Handler Enhancement
- Update existing webhook to handle Instagram comments/messages (Phase 12 prep)

### Frontend Pages

#### Update `/social` page
- Display connected Meta accounts with:
  - Profile picture
  - Account name
  - Platform (Facebook Page / Instagram)
  - Page ID / Instagram Account ID
  - Connection status (Active/Expired/Error)
  - Permissions granted
  - Token expiry date
  - Last sync time
- Actions: Connect, Test, Reconnect, Disconnect
- Mock data labeled for development

### Security Considerations
- OAuth tokens encrypted at rest (already implemented via `encrypt/decrypt`)
- No tokens returned to frontend
- Owner/admin authorization for sensitive operations
- Audit logging for all connect/disconnect/refresh actions

### Tests
- API route tests for OAuth flow (mocked)
- Service tests for token exchange
- Frontend component tests (mock data)

---

## Files to Create/Modify

### Backend
1. `apps/api/prisma/schema.prisma` - Add InstagramAccount, MetaWebhookSubscription models; extend SocialAccount
2. `apps/api/prisma/migrations/` - New migration SQL
3. `apps/api/src/services/social-publishing/index.ts` - Extend with Meta-specific OAuth flow, page token exchange, IG discovery
4. `apps/api/src/modules/social-publishing/routes.ts` - Add Meta-specific routes
5. `apps/api/src/modules/meta-ads/routes.ts` - Already exists, may need minor updates
6. `apps/api/src/modules/index.ts` - No change needed (already exports modules)

### Frontend
7. `apps/web/app/social/page.tsx` - Update with Meta account details, connect/reconnect/disconnect actions
8. `apps/web/components/Navbar.tsx` - Already has Social Publishing link

**No changes to:**
- Existing Google Ads routes
- Existing WhatsApp approval flow
- Existing content generation
- Existing analytics

### Environment Variables (already exist in .env.example)
- `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `FACEBOOK_REDIRECT_URI`
- `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_REDIRECT_URI`
- `META_APP_ID`, `META_APP_SECRET`, `META_ACCESS_TOKEN`, `META_AD_ACCOUNT_ID`

---

## Development Phases within Phase 10

### Step 1: Database Schema Updates
Add InstagramAccount and MetaWebhookSubscription models, extend SocialAccount

### Step 2: Backend API - Meta OAuth & Account Management
Implement Facebook OAuth flow with page token exchange, Instagram discovery

### Step 3: Backend API - Account Management Routes
Test, refresh, disconnect, webhook subscription

### Step 4: Frontend - Social Accounts Page
Update UI with Meta account details and actions

### Step 5: Testing
Unit tests for OAuth flow, token encryption, connection validation

---

**Ready to implement. Awaiting your confirmation to proceed.**
