export async function initializeCompletionMailPreference(request) {
  if (request.original) return;

  // API routes can set this explicitly; preserve it instead of replacing it
  // with the account preference below.
  if (typeof request.object.get('EnableCompletionMail') === 'boolean') return;

  const extUserPointer = request.object.get('ExtUserPtr');
  const extUserId = extUserPointer?.id || extUserPointer?.objectId;
  if (!extUserId) {
    request.object.set('EnableCompletionMail', true);
    return;
  }

  try {
    const extUserQuery = new Parse.Query('contracts_Users');
    const extUser = await extUserQuery.get(extUserId, { useMasterKey: true });
    const preference = extUser.get('EnableCompletionMail');
    request.object.set('EnableCompletionMail', preference !== false);
  } catch (error) {
    console.error('Failed to read completion mail preference:', error?.message || error);
    request.object.set('EnableCompletionMail', true);
  }
}
