# API Setup Guide

This document lists every external API integration, required credentials, and how to obtain them.

## 1. NVIDIA Nemotron 3.5 Lightning (AI Content Generation)

Purpose: Generate hooks, scripts, captions, hashtags, YouTube titles/descriptions.

| Env Var | Required | Description |
|---------|----------|-------------|
| `NEMOTRON_API_KEY` | Yes | API key from NVIDIA build.nvidia.com |
| `NEMOTRON_BASE_URL` | No | Default: `https://api.nemotron.nvidia.com/v1` |
| `NEMOTRON_MODEL` | No | Default: `nemotron-3.5-lightning` |
| `MOCK_AI` | No | Set `true` for labeled mock responses (UI dev) |

**How to get credentials:**
1. Visit https://build.nvidia.com
2. Sign up and create an API key for Nemotron models
3. Add the key to `.env`

**Dev mode:** Set `MOCK_AI=true` — returns labeled sample content, no API call made.

---

## 2. Image Generation

Providers: DALL-E 3, Midjourney, Stability AI, Leonardo.

| Env Var | Required | Description |
|---------|----------|-------------|
| `IMAGE_PROVIDER` | No | `dalle-3` \| `midjourney` \| `stability` \| `leonardo` |
| `IMAGE_API_KEY` | Yes (if real) | Provider API key |
| `IMAGE_BASE_URL` | No | Provider API base URL |
| `MOCK_IMAGE` | No | Set `true` for labeled mock image URLs |

**Rule:** Status = `ready` only when a real file URL exists. Never claim success without a file.

---

## 3. Video Generation

Providers: Runway, Pika Labs, HeyGen, Synthesia.

| Env Var | Required | Description |
|---------|----------|-------------|
| `VIDEO_PROVIDER` | No | `runway` \| `pika` \| `hey-gen` \| `synthesia` |
| `VIDEO_API_KEY` | Yes (if real) | Provider API key |
| `VIDEO_BASE_URL` | No | Provider API base URL |
| `MOCK_VIDEO` | No | Set `true` for labeled mock video URLs |

**Rule:** Never claim a video was generated unless the API returned a real `.mp4` file URL. On failure: status=`failed`, error logged, retry queued.

---

## 4. Voiceover & Subtitles

Providers: ElevenLabs, Azure TTS, Google TTS.

| Env Var | Required | Description |
|---------|----------|-------------|
| `VOICEOVER_PROVIDER` | No | `elevenlabs` \| `azure-tts` \| `google-tts` |
| `VOICEOVER_API_KEY` | Yes (if real) | Provider API key |
| `VOICEOVER_BASE_URL` | No | Provider API base URL |
| `MOCK_VOICEOVER` | No | Set `true` for mock |

---

## 5. WhatsApp Approval

Provider: Twilio WhatsApp API OR Meta WhatsApp Business API.

| Env Var | Required | Description |
|---------|----------|-------------|
| `WHATSAPP_PROVIDER` | No | `twilio` \| `meta-whatsapp-business` |
| `TWILIO_ACCOUNT_SID` | Yes (Twilio) | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | Yes (Twilio) | Twilio Auth Token |
| `TWILIO_FROM` | Yes (Twilio) | WhatsApp sender (e.g. `whatsapp:+14155238886`) |
| `META_WHATSAPP_TOKEN` | Yes (Meta) | Meta WhatsApp Business token |
| `META_WHATSAPP_PHONE_NUMBER_ID` | Yes (Meta) | Phone number ID |
| `OWNER_WHATSAPP_NUMBER` | Yes | Owner's WhatsApp (E.164, e.g. `+919876543210`) |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | No | Webhook verify token |

**How to get credentials (Twilio):**
1. Sign up at https://www.twilio.com
2. Enable WhatsApp Sandbox or WhatsApp Business API
3. Get Account SID, Auth Token, and From number
4. Add owner's WhatsApp number to sandbox

**How to get credentials (Meta):**
1. Create a WhatsApp Business app in Meta Developer Console
2. Add WhatsApp product, get phone number ID and token

---

## 6. Social Media OAuth

### YouTube
| Env Var | Description |
|---------|-------------|
| `YOUTUBE_CLIENT_ID` | Google Cloud Console OAuth client ID |
| `YOUTUBE_CLIENT_SECRET` | OAuth client secret |
| `YOUTUBE_REDIRECT_URI` | `http://localhost:4000/api/social/youtube/callback` |

**Setup:** Create project in Google Cloud Console, enable YouTube Data API v3, create OAuth credentials.

### Facebook / Instagram
| Env Var | Description |
|---------|-------------|
| `FACEBOOK_APP_ID` | Meta App ID |
| `FACEBOOK_APP_SECRET` | Meta App Secret |
| `FACEBOOK_REDIRECT_URI` | `http://localhost:4000/api/social/facebook/callback` |

**Setup:** Create app in Meta Developer Console, add Facebook Login and Instagram products.

### LinkedIn
| Env Var | Description |
|---------|-------------|
| `LINKEDIN_CLIENT_ID` | LinkedIn App Client ID |
| `LINKEDIN_CLIENT_SECRET` | LinkedIn App Client Secret |
| `LINKEDIN_REDIRECT_URI` | `http://localhost:4000/api/social/linkedin/callback` |

**Setup:** Create app in LinkedIn Developer Portal, apply for Share on LinkedIn permissions.

---

## 7. Google Ads

| Env Var | Required | Description |
|---------|----------|-------------|
| `GOOGLE_ADS_DEVELOPER_TOKEN` | Yes | Google Ads API developer token |
| `GOOGLE_ADS_CLIENT_ID` | Yes | OAuth client ID |
| `GOOGLE_ADS_CLIENT_SECRET` | Yes | OAuth client secret |
| `GOOGLE_ADS_REFRESH_TOKEN` | Yes | OAuth refresh token |
| `GOOGLE_ADS_LOGIN_CUSTOMER_ID` | Yes | Google Ads customer ID |
| `GOOGLE_ADS_REQUIRE_OWNER_APPROVAL` | No | Default `true` — owner approval required before any write |

**⚠️ Security:** No campaign is created, enabled, or changed without explicit owner approval + audit log. No auto-spend.

**Setup:** Apply for Google Ads API access at https://ads.google.com/developers/

---

## 8. Meta Ads (Facebook / Instagram Advertising)

| Env Var | Required | Description |
|---------|----------|-------------|
| `META_APP_ID` | Yes | Meta App ID |
| `META_APP_SECRET` | Yes | Meta App Secret |
| `META_ACCESS_TOKEN` | Yes | System user access token |
| `META_AD_ACCOUNT_ID` | Yes | Ad account ID |
| `META_ADS_REQUIRE_OWNER_APPROVAL` | No | Default `true` |

**⚠️ Security:** No campaign launch or change without explicit owner approval + audit log.

---

## 9. Meta Social Connect (Facebook Page + Instagram Professional Account)

| Env Var | Required | Description |
|---------|----------|-------------|
| `META_APP_ID` | Yes | Meta App ID |
| `META_APP_SECRET` | Yes | Meta App Secret |
| `META_ACCESS_TOKEN` | Yes | Meta System User access token |
| `META_AD_ACCOUNT_ID` | Yes | Meta Ad Account ID |
| `FACEBOOK_APP_ID` | Yes | Facebook App ID |
| `FACEBOOK_APP_SECRET` | Yes | Facebook App Secret |
| `FACEBOOK_REDIRECT_URI` | Yes | `http://localhost:4000/api/social/facebook/callback` |
| `INSTAGRAM_APP_ID` | Yes | Instagram App ID |
| `INSTAGRAM_APP_SECRET` | Yes | Instagram App Secret |
| `INSTAGRAM_REDIRECT_URI` | Yes | `http://localhost:4000/api/social/instagram/callback` |

**Setup Steps:**

1. **Create Meta App:** Go to https://developers.facebook.com/ and create a new app
2. **Add Products:** Add "Facebook Login" and "Instagram Basic Display" products
3. **Configure OAuth Redirect:** Add `http://localhost:4000/api/social/facebook/callback` and `http://localhost:4000/api/social/instagram/callback` to your app's OAuth redirect URIs
4. **Get App Credentials:** Get App ID and App Secret from your Meta app dashboard
5. **Get System User Token:** Create a system user in Meta Business Suite and generate an access token with `pages_read_engagement`, `pages_manage_posts`, `instagram_basic` permissions

**Facebook Page Connection Flow:**
1. User clicks "Connect Facebook"
2. Redirects to Meta OAuth login
3. User selects which Facebook Page to connect
4. System exchanges code for page access token
5. Page is stored as a SocialAccount with page access token

**Instagram Professional Account Connection Flow:**
1. User clicks "Connect Instagram"
2. Redirects to Meta OAuth login
3. User authorizes Instagram Basic Display
4. System exchanges code for Instagram access token
5. Instagram account is stored linked to the Facebook Page

**Required Permissions:**
- `pages_show_pages` - List Facebook Pages
- `pages_read_engagement` - Read page engagement metrics
- `pages_manage_posts` - Publish to Facebook Page
- `instagram_basic` - Read Instagram profile and media
- `instagram_content_publish` - Publish to Instagram (if available)

---

## 10. Object Storage (Media Files)

| Env Var | Description |
|---------|-------------|
| `STORAGE_PROVIDER` | `s3` \| `minio` \| `r2` |
| `S3_BUCKET` | Bucket name |
| `S3_REGION` | Region (default `us-east-1`) |
| `S3_ACCESS_KEY_ID` | Access key |
| `S3_SECRET_ACCESS_KEY` | Secret key |
| `S3_ENDPOINT` | Custom endpoint (MinIO/R2) |

**Local dev:** Use MinIO via docker-compose (`S3_ENDPOINT=http://localhost:9000`).

---

## 11. Email (Password Reset + Weekly Reports)

| Env Var | Description |
|---------|-------------|
| `SMTP_HOST` | SMTP host |
| `SMTP_PORT` | SMTP port (587 STARTTLS / 465 TLS) |
| `SMTP_USER` | SMTP username |
| `SMTP_PASS` | SMTP password |
| `SMTP_FROM` | From address |
| `RESEND_API_KEY` | Optional Resend API key (alternative to SMTP) |
| `EMAIL_FROM` | Sender for Resend, e.g. `Ritesh Enterprises <no-reply@domain>` |
| `PASSWORD_RESET_TTL_MINUTES` | Reset link validity (default 30) |
| `PASSWORD_RESET_RECOVERY_CODE` | Owner lockout recovery code (env-only, ≥ 8 chars) |

`GET /api/auth/password-reset/status` reports honestly whether email/recovery is configured. Without SMTP/Resend, `POST /api/auth/forgot-password` returns `delivery: "unavailable"` and the web page points the owner to the recovery-code form. With email configured, it emails a single-use `/reset-password?token=...` link (token hash stored on the user row, 30-minute expiry). If email is not configured, weekly reports are delivered via WhatsApp instead.

---

## Development Defaults

For initial UI development without any credentials, set all `MOCK_*` variables to `true` in `.env`. All mock responses are clearly labeled.
