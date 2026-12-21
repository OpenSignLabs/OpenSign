import crypto from 'node:crypto';
import { isPendingContactBookUser } from './ContactBookSignup.js';
const normalizeLoginUsername = email =>
  typeof email === 'string' ? email.trim().toLowerCase() : '';
const getInternalLoginSecret = () =>
  process.env.INTERNAL_LOGIN_CONTEXT_SECRET || process.env.MASTER_KEY || '';
const loginWithInternalContext = (username, password) =>
  Parse.User.logIn(username, password, {
    context: { opensignInternalLogin: getInternalLoginSecret() },
  });

const getSafeUserInfo = user => {
  const userInfo = user.toJSON();
  const safeUser = {};
  for (const field of [
    'objectId',
    'username',
    'email',
    'emailVerified',
    'name',
    'phone',
    'ProfilePic',
    'createdAt',
    'updatedAt',
  ]) {
    if (userInfo[field] !== undefined) safeUser[field] = userInfo[field];
  }
  return safeUser;
};

export default async function loginUser(request) {
  const suppliedEmail = request.params?.email;
  const password = request.params?.password;
  const username = normalizeLoginUsername(suppliedEmail);

  if (!username || typeof password !== 'string' || !password) {
    throw new Parse.Error(Parse.Error.PASSWORD_MISSING, 'username/password is missing.');
  }

  try {
    const user = await loginWithInternalContext(username, password);
    if (!user) {
      throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'user not found.');
    }

    const userInfo = getSafeUserInfo(user);
    if (await isPendingContactBookUser(user)) {
      return {
        ...userInfo,
        contactBookSignupPending: true,
        sessionToken: user.getSessionToken(),
      };
    }

    return {
      ...userInfo,
      sessionToken: user.getSessionToken(),
    };
  } catch (err) {
    console.log('err in login user', err);
    throw err;
  }
}
