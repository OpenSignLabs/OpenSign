import { MongoClient } from 'mongodb';

const SESSION_BATCH_SIZE = 500;
let mongoClient;

const getUserCollection = () => {
  mongoClient ??= new MongoClient(
    process.env.DATABASE_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/dev',
    { readPreference: 'primary' }
  );
  return mongoClient.db().collection('_User');
};

export async function isContactBookPasswordUpdateRequired(userId) {
  if (!userId) return false;
  const user = await getUserCollection().findOne(
    { _id: userId },
    { projection: { contactBookPasswordUpdateRequired: 1 } }
  );
  return Boolean(user?.contactBookPasswordUpdateRequired);
}

export async function revokeUserSessions(userId) {
  if (!userId) return;

  const userPointer = {
    __type: 'Pointer',
    className: '_User',
    objectId: userId,
  };
  for (;;) {
    const query = new Parse.Query('_Session');
    query.equalTo('user', userPointer);
    query.ascending('createdAt');
    query.limit(SESSION_BATCH_SIZE);
    const sessions = await query.find({ useMasterKey: true });
    if (!sessions.length) return;

    await Parse.Object.destroyAll(sessions, { useMasterKey: true });
    if (sessions.length < SESSION_BATCH_SIZE) return;
  }
}

export async function revokeUserApiTokens(userId) {
  if (!userId) return;
  const query = new Parse.Query('appToken');
  query.equalTo('userId', {
    __type: 'Pointer',
    className: '_User',
    objectId: userId,
  });
  const tokens = await query.find({ useMasterKey: true });
  if (tokens.length) {
    await Parse.Object.destroyAll(tokens, { useMasterKey: true });
  }
}

export async function revokeSessionToken(sessionToken) {
  if (!sessionToken) return;
  const query = new Parse.Query('_Session');
  query.equalTo('sessionToken', sessionToken);
  const sessions = await query.find({ useMasterKey: true });
  if (sessions.length) {
    await Parse.Object.destroyAll(sessions, { useMasterKey: true });
  }
}
