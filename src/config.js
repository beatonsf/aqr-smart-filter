/* Comment write-back target: the Apps Script web app bound to the "AQR Comments" Google Sheet (data-app/apps-script/Code.gs).
 * url       = the /exec URL as deployed for your domain (script.google.com/a/macros/<domain>/s/<id>/exec)
 * publicUrl = the same deployment without the domain part (script.google.com/macros/s/<id>/exec); used when the
 *             deployment's "Who has access" is Anyone. The app tries publicUrl first, then url.
 * Leave url empty to keep comments in the viewer's browser only. key must match KEY in Code.gs. */
window.AQR_COMMENTS = {
  url: 'https://script.google.com/a/macros/salesforce.com/s/AKfycbykwtm40LZuG4kIqI_oBfJ_OshdhYjVY2g5CPhXON_7OIQjf85fHNCR7u0N1QLo1Zp-/exec',
  publicUrl: 'https://script.google.com/macros/s/AKfycbykwtm40LZuG4kIqI_oBfJ_OshdhYjVY2g5CPhXON_7OIQjf85fHNCR7u0N1QLo1Zp-/exec',
  key: 'aqr-demo-2026'
};
