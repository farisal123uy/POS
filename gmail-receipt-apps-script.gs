function doPost(event) {
  try {
    const payload = JSON.parse(event?.postData?.contents || '{}');
    const expectedSecret = PropertiesService.getScriptProperties().getProperty('CALCR_MAIL_SECRET');
    if (!expectedSecret || payload.secret !== expectedSecret) {
      return jsonResponse({ ok: false, error: 'Permintaan email tidak terotorisasi.' });
    }

    const to = String(payload.to || '').trim();
    const subject = String(payload.subject || '').trim();
    const text = String(payload.text || '');
    const html = String(payload.html || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject || !text || !html) {
      return jsonResponse({ ok: false, error: 'Data email tidak lengkap atau tidak valid.' });
    }

    GmailApp.sendEmail(to, subject, text, { htmlBody: html, name: 'CALCR Coffee' });
    return jsonResponse({ ok: true });
  } catch (error) {
    console.error(error);
    return jsonResponse({ ok: false, error: 'Gmail gagal mengirim email.' });
  }
}

function jsonResponse(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
