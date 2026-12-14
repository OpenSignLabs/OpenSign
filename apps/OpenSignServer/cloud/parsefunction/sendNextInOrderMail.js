import { mailTemplate, replaceMailVaribles } from '../../Utils.js';
import {
  COMPLETION_ACTIVITIES,
  findPlaceholderIndex,
  isCompletionRelevant,
} from '../../utils/workflowUtils.js';
import { resolveBrandContext } from '../../utils/brandContext.js';

export default async function sendNextInOrderMail({ doc, signedContactId, publicUrl }) {
  if (!doc || doc.IsSendMail === false) return;

  const placeholders = (doc.Placeholders || []).filter(
    placeholder => placeholder?.Role !== 'prefill'
  );
  const signers = doc.Signers || [];
  const placeholderIndex = findPlaceholderIndex(placeholders, signedContactId);
  const currentIndex =
    placeholderIndex >= 0
      ? placeholderIndex
      : signers.findIndex(signer => signer?.objectId === signedContactId);
  if (currentIndex < 0) return;

  let nextIndex = currentIndex + 1;
  while (nextIndex < placeholders.length && !isCompletionRelevant(placeholders[nextIndex])) {
    nextIndex++;
  }

  const nextPlaceholder = placeholders[nextIndex];
  if (!nextPlaceholder) return;

  const nextContactId = nextPlaceholder.signerObjId || nextPlaceholder.signerPtr?.objectId;
  const nextSigner = nextContactId
    ? signers.find(signer => signer?.objectId === nextContactId) || nextPlaceholder.signerPtr
    : signers[nextIndex];
  const recipient = nextPlaceholder.email || nextSigner?.Email;
  if (!recipient) return;

  if (
    nextContactId &&
    doc.AuditTrail?.some(
      entry =>
        entry.UserPtr?.objectId === nextContactId && COMPLETION_ACTIVITIES.includes(entry.Activity)
    )
  ) {
    return;
  }

  const owner = doc.ExtUserPtr || {};
  const tenant = owner.TenantId || {};
  const senderEmail = doc.SenderMail || owner.Email || '';
  const senderName = doc.SenderName || doc.EmailSenderName || owner.Name || '';
  const requestBody =
    doc.RequestBody ||
    (tenant.AllowUserEmailTemplate && (owner.RequestBody || owner.MailBody)) ||
    tenant.RequestBody ||
    tenant.MailTemplate?.body ||
    '';
  const requestSubject =
    doc.RequestSubject ||
    (tenant.AllowUserEmailTemplate && (owner.RequestSubject || owner.MailSubject)) ||
    tenant.RequestSubject ||
    tenant.MailTemplate?.subject ||
    '';
  const expiry =
    doc.ExpiryDate?.iso ||
    doc.ExpiryDate ||
    new Date(Date.now() + (doc.TimeToCompleteDays || 15) * 24 * 60 * 60 * 1000);
  const localExpireDate = expiry
    ? new Date(expiry).toLocaleDateString('en-US', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';
  const signingToken = [doc.objectId, recipient, nextContactId].filter(Boolean).join('/');
  const appOrigin = new URL(publicUrl).origin;
  const signingUrl = `${appOrigin}/login/${Buffer.from(signingToken).toString('base64')}`;
  const mailParams = {
    note: doc.Note || '',
    senderName,
    senderMail: senderEmail,
    title: doc.Name,
    organization: owner.Company || '',
    localExpireDate,
    signingUrl,
    appName: resolveBrandContext({ tenant }).productName,
  };

  const replacement =
    requestBody && requestSubject
      ? replaceMailVaribles(requestSubject, `<html><body>${requestBody}</body></html>`, {
          document_title: doc.Name,
          note: doc.Note || '',
          sender_name: senderName,
          sender_mail: senderEmail,
          sender_phone: owner.Phone || '',
          receiver_name: nextSigner?.Name || '',
          receiver_email: recipient,
          receiver_phone: nextSigner?.Phone || '',
          expiry_date: localExpireDate,
          company_name: owner.Company || '',
          signing_url: signingUrl,
        })
      : null;
  const fallback = mailTemplate(mailParams);

  const mailRequest = {
    mailparams: mailParams,
    extUserId: owner.objectId,
    recipient,
    subject: replacement?.subject || fallback.subject,
    from: senderName || senderEmail,
    replyto: senderEmail,
    html: replacement?.body || fallback.body,
  };
  const result = await Parse.Cloud.run('sendmailv3', mailRequest, { useMasterKey: true });
  if (result?.status !== 'success') {
    throw new Error(`sendmailv3 returned status: ${result?.status || 'unknown'}`);
  }
}
