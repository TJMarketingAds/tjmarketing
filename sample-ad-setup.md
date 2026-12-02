# Sample Ad Generator — Setup Guide (Automated)

## What this is now

`try.html` takes a visitor's location, service, key info, email, and one photo. On submit, the backend:
1. **Blocks a second submission from the same email** (checked server-side against a Google Sheet — not just a front-end check that's easy to bypass).
2. **Caps total submissions per day** (default 50) so a bot or troll can't silently burn through your Higgsfield credits.
3. Uploads the photo to Higgsfield and generates a sample ad using the **`marketing_studio_image`** model — built specifically for "product/business photo → ad image." Cost is roughly **2 Higgsfield credits per generation**.
4. Polls for the result (typically 5–60 seconds) and **shows it directly on the page** — plus emails it to the visitor and emails you a copy.
5. If generation fails or times out, it doesn't just error out — it falls back to the old manual flow: the request is logged, you're emailed the photo + details, and the visitor gets a "24–48 hours" email instead. So worst case, nothing is lost.

## One-time setup

### 1. Get Higgsfield API credentials (a completely separate account from your plan)

**This is not the same credits or login as your regular Higgsfield app.** Higgsfield's own docs are explicit: "A subscription on higgsfield.ai and the API are two separate products with separate billing. Your plan, credits, and Unlimited access exist only on the website; the API runs on its own account balance in US dollars." You do NOT need your existing plan to use the API, and your existing plan's credits won't cover it either way.

1. Go to **console.higgsfield.ai** (their docs also refer to this as "Open Higgsfield" / `open.higgsfield.ai` — use whichever one the sign-up link actually takes you to).
2. Sign up for an **API account** — this is a separate account creation step, not just logging into your existing one.
3. **Register a payment method and fund the balance.** It's pay-as-you-go in USD, $5 minimum top-up. Funds expire a year after you add them. Each sample-ad generation costs roughly 2 credits (fractions of a cent to a few cents depending on Higgsfield's credit pricing — check the current rate in the Console before funding a large amount).
4. Once signed up, find **API credentials** (Settings/Integrations) and create a new credential.
5. You'll get a **Key ID** and a **Key Secret**. Copy both now — the secret is often shown only once.
6. **Important:** find the `marketing_studio_image` model's own page/reference in the Console and copy its exact **submit endpoint path**. The script currently has a best-guess placeholder:
   ```
   var HF_SUBMIT_PATH = '/higgsfield-ai/marketing-studio-image/v1'; // <- verify in Console
   ```
   Each Higgsfield model documents its own exact path and example request — replace this line with what the Console actually shows for that model. If it's wrong, generation will fail gracefully (requests fall back to the manual 24–48hr flow, so nothing breaks) — you'll see the error in the "needs_manual" rows in the sheet.

### 2. Deploy the Apps Script
1. Go to [script.google.com](https://script.google.com) → **New Project**.
2. Paste in the contents of `sample-ad-apps-script.gs`.
3. **Project Settings (gear icon) → Script Properties → Add script property**:
   - Property: `HIGGSFIELD_API_KEY`
   - Value: the whole credential string Higgsfield gave you, exactly as given — if it looked like `xxxxxxxx:xxxxxxx`, paste that whole thing including the colon, as one value, in this one property.
   
   Do this here, not in the code — keeps your credentials out of any file you might share or re-upload.
4. **Deploy → New deployment** → Type: **Web app** → Execute as: **Me** → Who has access: **Anyone**.
5. Authorize the permissions (Sheets, Drive, Gmail, and external requests — all expected).
6. Copy the **Web app URL** (ends in `/exec`).
7. In `try.html`, find:
   ```js
   var SAMPLE_AD_API = "PASTE_YOUR_SAMPLE_AD_APPS_SCRIPT_EXEC_URL_HERE";
   ```
   Replace with your URL, then re-upload `try.html` to GitHub.

### 3. Test it yourself before letting real visitors near it
Submit the form with your own email and a test photo. Watch for one of three outcomes:
- **Best case:** a generated ad appears on the page in under a minute. ✅
- **Falls back:** you get a "needs_manual" email + the request lands in the sheet with that status — means the endpoint path or model params need adjusting. Check the row's notes and fix `HF_SUBMIT_PATH` or the `medias`/prompt shape to match what the Console shows for that model.
- **Hard error:** check that the Script Property is named exactly `HIGGSFIELD_API_KEY` and its value is the full `xxxxxxxx:xxxxxxx` string with no extra spaces or quotes around it.

## Ongoing: adjusting the daily cap or the prompt

- `MAX_PER_DAY` in the script controls how many Higgsfield generations the public form can trigger per day — raise it once you trust the volume and cost.
- `buildPrompt_()` controls what's sent to the AI model — tweak the wording there to match your actual ad style more closely once you see real output.

## Fulfilling a "needs_manual" request

Same as before: open the row in the sheet, build the ad by hand (Canva/Higgsfield/whatever you use), email it to the address in that row, and update the Status column to `done`.
