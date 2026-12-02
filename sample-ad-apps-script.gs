/* ============================================================
   TJ MARKETING ADS — Sample Ad Request backend (AUTOMATED)
   Deploy as its own Google Apps Script Web App. See
   sample-ad-setup.md for full setup steps.

   This version calls the Higgsfield API directly to generate
   the sample ad automatically (no manual step) using the
   "marketing_studio_image" model. Typical turnaround: 5-60 seconds.
   ============================================================ */

var SHEET_NAME = 'Requests';
var DRIVE_FOLDER_NAME = 'TJ Marketing - Sample Ad Requests';
var NOTIFY_EMAIL = 'tjmarketingleads@gmail.com';
var MAX_PER_EMAIL = 1;          // free samples allowed per email address
var MAX_PER_DAY = 50;           // hard cap on Higgsfield spend per day — bot/abuse guard
var POLL_INTERVAL_MS = 3000;    // how often to check generation status
var MAX_POLL_ATTEMPTS = 20;     // ~60 seconds max wait before falling back to manual

// ---- Higgsfield credentials ----
// Set this in Project Settings → Script Properties (NOT hardcoded here):
//   HIGGSFIELD_API_KEY = the whole "xxxxxxxx:xxxxxxx" string Higgsfield gave you, as-is.
function hfAuthHeader_() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('HIGGSFIELD_API_KEY');
  if (!key) throw new Error('Higgsfield API credentials not set in Script Properties.');
  return 'Key ' + key;
}

// Marketing Studio Image — confirmed from open.higgsfield.ai API reference.
// Edit mode: pass the visitor's photo in image_urls with enhance_prompt false.
var HF_BASE = 'https://api.higgsfield.ai';
var HF_SUBMIT_PATH = '/marketing-studio/image';
var HF_UPLOAD_URL_ENDPOINT = HF_BASE + '/files/generate-upload-url';

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(['Timestamp', 'Email', 'Name', 'Location', 'Service', 'Info', 'SourceImageURL', 'GeneratedAdURL', 'Status', 'Business']);
  }
  return sheet;
}

function getFolder_() {
  var folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function todayCountOk_() {
  var props = PropertiesService.getScriptProperties();
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var key = 'count_' + today;
  var count = Number(props.getProperty(key) || 0);
  if (count >= MAX_PER_DAY) return false;
  props.setProperty(key, String(count + 1));
  return true;
}

// Upload the decoded image bytes to Higgsfield's temp storage and return the public URL.
function uploadToHiggsfield_(blob) {
  var uploadReq = UrlFetchApp.fetch(HF_UPLOAD_URL_ENDPOINT, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: hfAuthHeader_() },
    payload: JSON.stringify({ content_type: blob.getContentType() }),
    muteHttpExceptions: true
  });
  var uploadData = JSON.parse(uploadReq.getContentText());
  if (!uploadData.upload_url) throw new Error('Higgsfield upload URL request failed: ' + uploadReq.getContentText());

  var putHeaders = uploadData.upload_headers || { 'Content-Type': blob.getContentType() };
  UrlFetchApp.fetch(uploadData.upload_url, {
    method: 'put',
    headers: putHeaders,
    payload: blob,
    muteHttpExceptions: true
  });

  return uploadData.public_url;
}

function buildPrompt_(business, location, service, info) {
  return 'Turn this photo into a polished Facebook/Instagram feed ad for a local service business. ' +
    'Keep the real photo as the main visual. ' +
    (business ? 'Show the business name "' + business + '" clearly as the brand. ' : '') +
    'Add a short bold headline about "' + service + '", ' +
    'a small location line "' + location + '", and a clear call-to-action button like "Get A Free Quote". ' +
    (info ? 'Work in these selling points as short text: ' + info + '. ' : '') +
    'Clean, high-contrast, mobile-friendly layout, professional local-services ad style, all text spelled correctly.';
}

function submitHiggsfieldJob_(publicImageUrl, prompt) {
  var resp = UrlFetchApp.fetch(HF_BASE + HF_SUBMIT_PATH, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: hfAuthHeader_(), 'Idempotency-Key': Utilities.getUuid() },
    payload: JSON.stringify({
      prompt: prompt,
      image_urls: [publicImageUrl],
      resolution: '1k',
      aspect_ratio: '3:4',
      enhance_prompt: false
    }),
    muteHttpExceptions: true
  });
  var data = JSON.parse(resp.getContentText());
  if (!data.request_id) throw new Error('Higgsfield submit failed: ' + resp.getContentText());
  return data;
}

function pollHiggsfieldJob_(statusUrl) {
  for (var i = 0; i < MAX_POLL_ATTEMPTS; i++) {
    Utilities.sleep(POLL_INTERVAL_MS);
    var resp = UrlFetchApp.fetch(statusUrl, { headers: { Authorization: hfAuthHeader_() }, muteHttpExceptions: true });
    var data = JSON.parse(resp.getContentText());
    if (data.status === 'completed') return data;
    if (data.status === 'failed' || data.status === 'nsfw' || data.status === 'canceled') {
      throw new Error('Higgsfield generation ended with status: ' + data.status);
    }
    // otherwise still queued/processing — keep polling
  }
  throw new Error('Higgsfield generation timed out after ' + (POLL_INTERVAL_MS * MAX_POLL_ATTEMPTS / 1000) + 's');
}

function doPost(e) {
  try {
    var p = e.parameter;

    // Honeypot — real visitors never fill this hidden field; bots often do.
    if (p.website) return jsonOut_({ status: 'ok' }); // silently pretend success, do nothing

    var email = normalizeEmail_(p.email);
    var business = p.business || '';
    var name = p.name || '';
    var location = p.location || '';
    var service = p.service || '';
    var info = p.info || '';
    var imageBase64 = p.imageBase64 || '';
    var imageMime = p.imageMime || 'image/jpeg';

    if (!email || !service || !imageBase64) {
      return jsonOut_({ status: 'error', message: 'Missing required fields.' });
    }

    var sheet = getSheet_();
    var rows = sheet.getDataRange().getValues();
    var usedCount = 0;
    for (var i = 1; i < rows.length; i++) {
      if (normalizeEmail_(rows[i][1]) === email) usedCount++;
    }
    if (usedCount >= MAX_PER_EMAIL) {
      return jsonOut_({ status: 'duplicate', message: 'This email has already used its free sample ad.' });
    }

    if (!todayCountOk_()) {
      return jsonOut_({ status: 'error', message: 'We’ve hit today’s sample ad limit — please try again tomorrow, or book a free audit for the real thing.' });
    }

    // Save the source photo to Drive
    var ext = imageMime.indexOf('png') > -1 ? 'png' : 'jpg';
    var sourceBlob = Utilities.newBlob(Utilities.base64Decode(imageBase64), imageMime, email.replace(/[^a-z0-9]/g, '_') + '_' + Date.now() + '.' + ext);
    var sourceFile = getFolder_().createFile(sourceBlob);
    sourceFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    var sourceImageUrl = sourceFile.getUrl();

    // Log the request immediately (status: generating) so nothing is lost even if generation fails
    var rowIndex = sheet.getLastRow() + 1;
    sheet.appendRow([new Date(), email, name, location, service, info, sourceImageUrl, '', 'generating', business]);

    var generatedAdUrl = '';
    var finalStatus = 'generating';
    var errorMessage = '';

    try {
      var publicUrl = uploadToHiggsfield_(sourceBlob);
      var prompt = buildPrompt_(business, location, service, info);
      var submitData = submitHiggsfieldJob_(publicUrl, prompt);
      var result = pollHiggsfieldJob_(submitData.status_url);
      generatedAdUrl = result.images && result.images[0] && result.images[0].url;
      if (!generatedAdUrl) throw new Error('No image URL in Higgsfield response.');

      // Re-host the generated ad into our own Drive so it outlives Higgsfield's retention window
      var imgResp = UrlFetchApp.fetch(generatedAdUrl, { muteHttpExceptions: true });
      var adBlob = imgResp.getBlob().setName('ad_' + email.replace(/[^a-z0-9]/g, '_') + '_' + Date.now() + '.jpg');
      var adFile = getFolder_().createFile(adBlob);
      adFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      generatedAdUrl = adFile.getUrl();

      finalStatus = 'done';
    } catch (genErr) {
      errorMessage = genErr.message;
      finalStatus = 'needs_manual'; // falls back to the old manual-fulfillment flow
    }

    sheet.getRange(rowIndex, 8).setValue(generatedAdUrl); // GeneratedAdURL column
    sheet.getRange(rowIndex, 9).setValue(finalStatus);     // Status column

    // Notify the business owner either way
    try {
      MailApp.sendEmail({
        to: NOTIFY_EMAIL,
        subject: (finalStatus === 'done' ? 'Sample ad auto-generated — ' : 'Sample ad needs manual follow-up — ') + (business || name || email),
        body: 'Business: ' + business + '\nName: ' + name + '\nEmail: ' + email + '\nLocation: ' + location + '\nService: ' + service + '\nInfo: ' + info + '\n' +
          'Source photo: ' + sourceImageUrl + '\n' +
          (finalStatus === 'done' ? 'Generated ad: ' + generatedAdUrl : 'Generation failed (' + errorMessage + ') — please build and send this one manually.')
      });
    } catch (mailErr) { /* non-fatal */ }

    if (finalStatus === 'done') {
      try {
        MailApp.sendEmail({
          to: email,
          subject: 'Your free sample ad — TJ Marketing Ads',
          htmlBody: 'Hi ' + (name || '') + ',<br><br>Here\'s your free sample ad for "' + service + '" in ' + location + ':<br><br>' +
            '<img src="' + generatedAdUrl + '" style="max-width:400px;"><br><br>' +
            'Want results like this for real? <a href="https://calendly.com/tjmarketingleads/1hour">Book a free audit</a>.<br><br>— TJ Marketing Ads'
        });
      } catch (mailErr2) { /* non-fatal */ }
      return jsonOut_({ status: 'ok', imageUrl: generatedAdUrl });
    } else {
      try {
        MailApp.sendEmail({
          to: email,
          subject: 'Your free sample ad request — TJ Marketing Ads',
          body: 'Thanks ' + (name || '') + '! We got your request for "' + service + '" in ' + location + '. ' +
            'We\'ll send your sample ad to this email within 24-48 hours.\n\n— TJ Marketing Ads'
        });
      } catch (mailErr3) { /* non-fatal */ }
      // Still a success from the visitor's point of view — they'll get it by email shortly, just not instantly.
      return jsonOut_({ status: 'pending', message: 'We’re finishing your ad — it’ll land in your email within 24-48 hours.' });
    }
  } catch (err) {
    return jsonOut_({ status: 'error', message: err.message });
  }
}

function doGet(e) {
  return jsonOut_({ status: 'ok', message: 'Sample Ad backend is running.' });
}
