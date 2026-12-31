import { randomBytes } from 'node:crypto';

export default function generateSignerPassword() {
  return randomBytes(32).toString('base64url');
}
