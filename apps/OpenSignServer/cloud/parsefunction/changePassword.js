import { revokeSessionToken } from './passwordResetHelpers.js';

const isValidPassword = password =>
  typeof password === 'string' &&
  password.length >= 8 &&
  /[a-z]/.test(password) &&
  /[A-Z]/.test(password) &&
  /\d/.test(password) &&
  /[!@#$%^&*()\-_=+{};:,<.>]/.test(password);

export default async function changePassword(request) {
  const currentPassword = request.params?.currentPassword;
  const newPassword = request.params?.newPassword;
  const user = request.user;

  if (!user) {
    throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, 'User is not authenticated.');
  }
  if (!currentPassword || !newPassword) {
    throw new Parse.Error(Parse.Error.PASSWORD_MISSING, 'Current and new passwords are required.');
  }
  if (!isValidPassword(newPassword)) {
    throw new Parse.Error(
      Parse.Error.INVALID_ARGUMENT,
      'Password must have at least 8 characters, uppercase and lowercase letters, a number, and a special character.'
    );
  }

  const contactQuery = new Parse.Query('contracts_Contactbook');
  contactQuery.equalTo('UserId', {
    __type: 'Pointer',
    className: '_User',
    objectId: user.id,
  });
  contactQuery.notEqualTo('IsDeleted', true);
  const isContactBookUser = Boolean(await contactQuery.first({ useMasterKey: true }));
  const email = user.get('email') || user.get('username') || '';
  if (isContactBookUser && newPassword.trim().toLowerCase() === email.trim().toLowerCase()) {
    throw new Parse.Error(
      Parse.Error.INVALID_ARGUMENT,
      'Choose a password that is different from your email address.'
    );
  }

  const internalLoginSecret =
    process.env.INTERNAL_LOGIN_CONTEXT_SECRET || process.env.MASTER_KEY || '';
  if (!internalLoginSecret) {
    throw new Parse.Error(503, 'Password verification is temporarily unavailable.');
  }

  const verifiedUser = await Parse.User.logIn(user.get('username'), currentPassword, {
    context: { opensignInternalLogin: internalLoginSecret },
  });
  if (verifiedUser.id !== user.id) {
    await verifiedUser.logOut({ useMasterKey: true });
    throw new Parse.Error(
      Parse.Error.OPERATION_FORBIDDEN,
      'Unable to update this account password.'
    );
  }

  try {
    const userQuery = new Parse.Query(Parse.User);
    const storedUser = await userQuery.get(user.id, { useMasterKey: true });
    storedUser.set('password', newPassword);
    storedUser.unset('contactBookPasswordUpdateRequired');
    storedUser.unset('contactBookPasswordResetSentAt');
    if (isContactBookUser) storedUser.set('contactBookPasswordHasBeenUpdated', true);
    await storedUser.save(null, { useMasterKey: true });
    return { status: 'success', message: 'Password updated successfully.' };
  } finally {
    await revokeSessionToken(verifiedUser.getSessionToken());
  }
}
