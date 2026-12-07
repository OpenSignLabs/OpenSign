import { smtpenable, updateMailCount } from '../../Utils.js';
import { escapeHtml, renderEmailHeading, resolveBrandContext } from '../../utils/brandContext.js';
import { getOtpEmail, sendEmailOtp } from './emailOtp.js';

async function getDocument(docId) {
  try {
    const query = new Parse.Query('contracts_Document');
    query.equalTo('objectId', docId);
    query.include('ExtUserPtr');
    query.include('CreatedBy');
    query.include('Signers');
    query.include('AuditTrail.UserPtr');
    query.include('ExtUserPtr.TenantId');
    query.include('Placeholders');
    query.notEqualTo('IsArchive', true);
    const res = await query.first({ useMasterKey: true });
    const _res = res?.toJSON();
    return _res?.ExtUserPtr;
  } catch (err) {
    console.log('err ', err);
  }
}
async function sendMailOTPv1(request) {
  try {
    const email = getOtpEmail(request.params.email);
    if (!email) {
      throw new Parse.Error(Parse.Error.INVALID_EMAIL_ADDRESS, 'Please enter a valid email.');
    }
    const documentOwner = request.params?.docId
      ? await getDocument(request.params.docId)
      : undefined;
    const brand = resolveBrandContext({});
    const AppName = brand.productName;

    await sendEmailOtp(email, async code => {
      const mailsender = smtpenable ? process.env.SMTP_USER_EMAIL : process.env.MAILGUN_SENDER;
      await Parse.Cloud.sendEmail({
        sender: brand.senderName + ' <' + mailsender + '>',
        recipient: email,
        subject: `Your ${AppName} OTP`,
        text: 'otp email',
        html:
          `<html><head><meta http-equiv='Content-Type' content='text/html;charset=UTF-8' /></head><body><div style='background-color:#f5f5f5;padding:20px'><div style='background-color:white;'>${renderEmailHeading(brand, 'OTP Verification')}<div style='padding:20px;'><p style='font-family:system-ui;font-size:14px;'>Your OTP for ${escapeHtml(AppName)} verification is:</p><p style='text-decoration:none;font-weight:bolder;color:blue;font-size:45px;margin:20px;'>` +
          code +
          '</p></div></div></div></body></html>',
      });
      if (documentOwner?.objectId) {
        updateMailCount(documentOwner.objectId);
      }
    });
    return 'Otp send';
  } catch (err) {
    console.log('err in sendMailOTPv1');
    console.log(err);
    throw err;
  }
}
export default sendMailOTPv1;
