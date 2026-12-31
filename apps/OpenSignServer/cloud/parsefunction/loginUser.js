import { isPendingContactBookUser } from './ContactBookSignup.js';
import {
  revokeSessionToken,
  revokeUserApiTokens,
  revokeUserSessions,
} from './passwordResetHelpers.js';

const normalizeLoginUsername = email =>
  typeof email === 'string' ? email.trim().toLowerCase() : '';
const getInternalLoginSecret = () =>
  process.env.INTERNAL_LOGIN_CONTEXT_SECRET || process.env.MASTER_KEY || '';
const loginWithInternalContext = (username, password) =>
  Parse.User.logIn(username, password, {
    context: { opensignInternalLogin: getInternalLoginSecret() },
  });

const PASSWORD_UPDATE_REQUIRED = 'contactBookPasswordUpdateRequired';
const PASSWORD_RESET_SENT_AT = 'contactBookPasswordResetSentAt';
const PASSWORD_UPDATED = 'contactBookPasswordHasBeenUpdated';
const PASSWORD_RESET_RESEND_MS = 60 * 1000;
const PASSWORD_UPDATE_MESSAGE = 'Verification mail has been sent to your E-mail!';
const normalizeEmail = email => {
  const normalized = normalizeLoginUsername(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : '';
};
const passwordMatchesEmail = (password, ...emails) =>
  typeof password === 'string' &&
  emails.some(email => normalizeEmail(email) && normalizeEmail(password) === normalizeEmail(email));
let sendContactBookPasswordResetEmail = ({ email }) =>
  Parse.User.requestPasswordReset(email, { useMasterKey: true });

const findLoginUser = async email => {
  const byUsername = new Parse.Query(Parse.User);
  byUsername.equalTo('username', email);
  const user = await byUsername.first({ useMasterKey: true });
  if (user) return user;

  const byEmail = new Parse.Query(Parse.User);
  byEmail.equalTo('email', email);
  return byEmail.first({ useMasterKey: true });
};

const getActiveContactBookRecord = async user => {
  const query = new Parse.Query('contracts_Contactbook');
  query.equalTo('UserId', {
    __type: 'Pointer',
    className: '_User',
    objectId: user.id,
  });
  query.notEqualTo('IsDeleted', true);
  return query.first({ useMasterKey: true });
};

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

const requestPasswordUpdate = async (user, request) => {
  const sentAt = user.get(PASSWORD_RESET_SENT_AT);
  const recentlySent = sentAt && Date.now() - new Date(sentAt).getTime() < PASSWORD_RESET_RESEND_MS;

  if (!user.get(PASSWORD_UPDATE_REQUIRED)) {
    user.set(PASSWORD_UPDATE_REQUIRED, true);
    user.unset('twoFactorToken');
    user.unset('twoFactorTokenExpiry');
    await user.save(null, { useMasterKey: true });
  }
  await revokeUserSessions(user.id);
  await revokeUserApiTokens(user.id);

  if (!recentlySent) {
    await sendContactBookPasswordResetEmail({
      email: user.get('email') || user.get('username'),
      request,
      user,
    });
    user.set(PASSWORD_RESET_SENT_AT, new Date());
    await user.save(null, { useMasterKey: true });
  }

  return {
    passwordUpdateRequired: true,
    message: PASSWORD_UPDATE_MESSAGE,
  };
};

export default async function loginUser(request) {
  const suppliedEmail = request.params?.email;
  const password = request.params?.password;
  const username = normalizeLoginUsername(suppliedEmail);

  if (!username || typeof password !== 'string' || !password) {
    throw new Parse.Error(Parse.Error.PASSWORD_MISSING, 'username/password is missing.');
  }

  const candidate = await findLoginUser(username);

  const contactBookRecord = candidate ? await getActiveContactBookRecord(candidate) : null;
  const matchesEmailPassword = passwordMatchesEmail(
    password,
    username,
    candidate?.get('email'),
    candidate?.get('username')
  );

  // A matching email string alone is not enough to trigger a reset. Verify it
  // against the current credential; requestPasswordUpdate revokes that
  // temporary session and returns no authentication token.
  if (matchesEmailPassword) {
    if (candidate && contactBookRecord) {
      // Password updates are permanent for this account. If the email is
      // submitted again after a successful update, treat it as an ordinary
      // invalid password and never send another reset email.
      if (candidate.get(PASSWORD_UPDATED)) {
        throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'Invalid username/password.');
      }

      const authenticatedUser = await loginWithInternalContext(username, password);
      if (authenticatedUser.id !== candidate.id) {
        await revokeSessionToken(authenticatedUser.getSessionToken());
        throw new Parse.Error(
          Parse.Error.OPERATION_FORBIDDEN,
          'Unable to authenticate this contact book account.'
        );
      }
      return requestPasswordUpdate(authenticatedUser, request);
    }
    throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'Invalid username/password.');
  }

  try {
    const user = await loginWithInternalContext(username, password);
    if (!user) {
      throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'user not found.');
    }

    if (contactBookRecord && user.get(PASSWORD_UPDATE_REQUIRED)) {
      user.unset(PASSWORD_UPDATE_REQUIRED);
      user.unset(PASSWORD_RESET_SENT_AT);
      user.set(PASSWORD_UPDATED, true);
      await user.save(null, { useMasterKey: true });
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
