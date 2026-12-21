const getPendingContactBook = async user => {
  const registeredQuery = new Parse.Query('contracts_Users');
  registeredQuery.equalTo('UserId', {
    __type: 'Pointer',
    className: '_User',
    objectId: user.id,
  });
  if (await registeredQuery.first({ useMasterKey: true })) return null;

  const contactQuery = new Parse.Query('contracts_Contactbook');
  contactQuery.equalTo('UserId', {
    __type: 'Pointer',
    className: '_User',
    objectId: user.id,
  });
  contactQuery.notEqualTo('IsDeleted', true);
  return contactQuery.first({ useMasterKey: true });
};

export const isPendingContactBookUser = async user => Boolean(await getPendingContactBook(user));
