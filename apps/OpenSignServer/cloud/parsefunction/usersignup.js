import { isPendingContactBookUser } from './ContactBookSignupOtp.js';

const normalizeEmail = email => {
  const [localPart, domain] = email.split('@');
  return `${localPart.replace(/\./g, '')}@${domain}`;
};

async function saveUser(userDetails, requestUser) {
  const normalizedEmail = normalizeEmail(userDetails.email.toLowerCase().replace(/\s/g, ''));
  const userQuery = new Parse.Query(Parse.User);
  userQuery.equalTo('username', userDetails.email.toLowerCase().replace(/\s/g, ''));
  const userRes = await userQuery.first({ useMasterKey: true });

  if (userRes) {
    // Existing accounts may continue only when the caller is already authenticated as that account.
    if (!requestUser || requestUser.id !== userRes.id) {
      throw new Parse.Error(
        Parse.Error.OPERATION_FORBIDDEN,
        'An authenticated session for this account is required.'
      );
    }
    return { id: userRes.id, sessionToken: requestUser.getSessionToken() };
  } else {
    const user = new Parse.User();
    user.set('username', userDetails.email);
    user.set('password', userDetails.password);
    user.set('email', userDetails?.email?.toLowerCase()?.replace(/\s/g, ''));
    user.set('normalizedEmail', normalizedEmail);

    if (userDetails?.phone) {
      user.set('phone', userDetails.phone);
    }
    user.set('name', userDetails.name);

    const res = await user.signUp();
    // console.log("res ", res);
    return { id: res.id, sessionToken: res.getSessionToken() };
  }
}
export default async function usersignup(request) {
  const userDetails = request.params.userDetails;
  const email = userDetails?.email?.toLowerCase()?.replace(/\s/g, '');
  let contactBookUser = request.user;
  if (!contactBookUser && email) {
    const userQuery = new Parse.Query(Parse.User);
    userQuery.equalTo('email', email);
    contactBookUser = await userQuery.first({ useMasterKey: true });
  }
  const isContactBookSignup = contactBookUser && (await isPendingContactBookUser(contactBookUser));
  let isGoogleAuthenticated = false;
  if (request.user) {
    const authenticatedUserQuery = new Parse.Query(Parse.User);
    const authenticatedUser = await authenticatedUserQuery.get(request.user.id, {
      useMasterKey: true,
    });
    isGoogleAuthenticated = Boolean(authenticatedUser.get('authData')?.google);
  }
  if (isContactBookSignup) {
    const verifiedAt = request.user?.get('contactBookSignupOtpVerifiedAt');
    if (
      !request.user ||
      request.user.id !== contactBookUser.id ||
      (!isGoogleAuthenticated &&
        (!verifiedAt || Date.now() - new Date(verifiedAt).getTime() > 15 * 60 * 1000)) ||
      request.user.get('email') !== email
    ) {
      throw new Parse.Error(
        Parse.Error.OPERATION_FORBIDDEN,
        'Verify your email before completing registration.'
      );
    }
  }

  try {
    const user = await saveUser(userDetails, request.user);
    const extQuery = new Parse.Query('contracts_Users');
    extQuery.equalTo('UserId', {
      __type: 'Pointer',
      className: '_User',
      objectId: user.id,
    });
    const extUser = await extQuery.first({ useMasterKey: true });
    if (extUser) {
      return { message: 'User already exist' };
    } else {
      // console.log("role ", role);
      const partnerCls = Parse.Object.extend('partners_Tenant');
      const partnerQuery = new partnerCls();
      partnerQuery.set('UserId', {
        __type: 'Pointer',
        className: '_User',
        objectId: user.id,
      });

      if (userDetails?.phone) {
        partnerQuery.set('ContactNumber', userDetails.phone);
      }
      partnerQuery.set('TenantName', userDetails.company);
      partnerQuery.set('EmailAddress', userDetails?.email?.toLowerCase()?.replace(/\s/g, ''));
      partnerQuery.set('IsActive', true);
      partnerQuery.set('CreatedBy', {
        __type: 'Pointer',
        className: '_User',
        objectId: user.id,
      });
      if (userDetails && userDetails.pincode) {
        partnerQuery.set('PinCode', userDetails.pincode);
      }
      if (userDetails && userDetails.country) {
        partnerQuery.set('Country', userDetails.country);
      }
      if (userDetails && userDetails.state) {
        partnerQuery.set('State', userDetails.state);
      }
      if (userDetails && userDetails.city) {
        partnerQuery.set('City', userDetails.city);
      }
      if (userDetails && userDetails.address) {
        partnerQuery.set('Address', userDetails.address);
      }
      const tenantRes = await partnerQuery.save(null, { useMasterKey: true });
      // console.log("tenantRes ", tenantRes);
      const newObj = new Parse.Object('contracts_Users');
      newObj.set('UserId', {
        __type: 'Pointer',
        className: '_User',
        objectId: user.id,
      });
      // Signup cannot grant an administrator role from client-provided input.
      newObj.set('UserRole', 'contracts_User');
      newObj.set('Email', userDetails?.email?.toLowerCase()?.replace(/\s/g, ''));
      newObj.set('Name', userDetails.name);
      if (userDetails?.phone) {
        newObj.set('Phone', userDetails?.phone);
      }
      newObj.set('TenantId', {
        __type: 'Pointer',
        className: 'partners_Tenant',
        objectId: tenantRes.id,
      });
      if (userDetails && userDetails.company) {
        newObj.set('Company', userDetails.company);
      }
      if (userDetails && userDetails.jobTitle) {
        newObj.set('JobTitle', userDetails.jobTitle);
      }
      if (userDetails && userDetails?.timezone) {
        newObj.set('Timezone', userDetails.timezone);
      }
      const extRes = await newObj.save(null, { useMasterKey: true });
      return { message: 'User sign up', sessionToken: user.sessionToken };
    }
  } catch (err) {
    console.log('Err ', err);
  }
}
