import { checkEmailOtp } from './emailOtp.js';

export default async function VerifyEmail(request) {
  try {
    const jwttoken = request?.headers?.jwttoken;
    const user = request?.user;

    if (!user) {
      throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, 'User is not authenticated.');
    }

    const email = (request.params.email || user.get('email') || '').trim();
    const normalizedEmail = email.toLowerCase();
    const userCurrentEmail = (user.get('email') || '').toLowerCase().trim();
    if (jwttoken && normalizedEmail !== userCurrentEmail) {
      throw new Parse.Error(Parse.Error.INVALID_PARAMETER, 'Invalid email.');
    }
    if ((await checkEmailOtp(email, request.params.otp)) !== 'valid') {
      throw new Parse.Error(400, 'OTP is invalid.');
    }

    const userQuery = new Parse.Query(Parse.User);
    const userObject = await userQuery.get(user.id, { useMasterKey: true });
    const currentEmail = (userObject?.get('email') || '').toLowerCase().trim();
    const changingEmail = Boolean(normalizedEmail) && normalizedEmail !== currentEmail;

    if (userObject?.get('emailVerified') && !changingEmail) {
      return { message: 'Email is already verified.' };
    }

    if (changingEmail) {
      // Sync the extended user first: if it fails the account is left
      // untouched, instead of changing the login address with a stale profile.
      const extQuery = new Parse.Query('contracts_Users');
      extQuery.equalTo('UserId', {
        __type: 'Pointer',
        className: '_User',
        objectId: userObject.id,
      });
      const extUser = await extQuery.first({ useMasterKey: true });
      if (extUser) {
        extUser.set('Email', normalizedEmail);
        extUser.set('NormalizedEmail', normalizedEmail);
        await extUser.save(null, { useMasterKey: true });
      }
      // The account address is the login name, so it has to move with it.
      userObject.set('username', normalizedEmail);
      userObject.set('email', normalizedEmail);
      userObject.set('normalizedEmail', normalizedEmail);
    }

    userObject.set('emailVerified', true);
    const result = await userObject.save(null, { useMasterKey: true });
    if (!result) {
      throw new Parse.Error(400, 'Something went wrong, please try again later!');
    }
    return {
      message: changingEmail ? 'Email changed and verified.' : 'Email is verified.',
    };
  } catch (err) {
    console.log('err ', err.code + ' ' + err.message);
    throw err;
  }
}
