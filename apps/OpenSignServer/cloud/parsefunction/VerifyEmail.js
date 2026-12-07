import { checkEmailOtp } from './emailOtp.js';

export default async function VerifyEmail(request) {
  try {
    const jwttoken = request?.headers?.jwttoken;
    let user = request?.user;

    if (!user) {
      throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, 'User is not authenticated.');
    }

    const email = request.params.email || user.get('email');
    if (email !== user.get('email')) {
      throw new Parse.Error(Parse.Error.INVALID_PARAMETER, 'Invalid email.');
    }
    if ((await checkEmailOtp(email, request.params.otp)) !== 'valid') {
      throw new Parse.Error(400, 'OTP is invalid.');
    }
    if (user.get('emailVerified')) {
      return { message: 'Email is already verified.' };
    }

    const userQuery = new Parse.Query(Parse.User);
    const userObject = await userQuery.get(user.id, { useMasterKey: true });
    userObject.set('emailVerified', true);
    const result = await userObject.save(null, { useMasterKey: true });
    if (!result) {
      throw new Parse.Error(400, 'Something went wrong, please try again later!');
    }
    return { message: 'Email is verified.' };
  } catch (err) {
    console.log('err ', err.code + ' ' + err.message);
    throw err;
  }
}
